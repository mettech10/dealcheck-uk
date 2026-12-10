-- ─────────────────────────────────────────────────────────────────────────
-- Dec 2026 pricing: no Free plan, Pro 14-day free trial, £4.99 one-offs.
--
-- 1. get_user_tier: the free monthly allowance drops from 3 to 0.
--    Users who signed up before 2026-12-11 (UK) keep analysing with no
--    card until 2026-12-25 00:00 UK ("launch grace"). Keep these dates in
--    sync with lib/trial.ts (LAUNCH_CUTOFF, GRACE_ENDS).
-- 2. get_user_credit_state: Pro on a Stripe trial ('trialing') counts as
--    unlimited (it was 'active' only), and free_limit reports 0.
--
-- Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_user_tier(p_user_id uuid)
 RETURNS TABLE(tier character varying, status character varying, free_analyses_used integer, paid_credits_remaining integer, can_analyse boolean, limit_reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tier VARCHAR;
  v_status VARCHAR;
  v_free_used INTEGER := 0;
  v_paid_credits INTEGER := 0;
  v_period DATE;
  v_carry INTEGER := 0;
  v_free_cap CONSTANT INTEGER := 0;
  v_grace BOOLEAN := FALSE;
BEGIN
  v_period := DATE_TRUNC('month', NOW())::DATE;

  -- Carry over unspent paid credits from earlier periods (unchanged).
  PERFORM 1
  FROM user_usage
  WHERE user_id = p_user_id AND period_start < v_period AND paid_analysis_credits > 0
  FOR UPDATE;

  SELECT COALESCE(SUM(paid_analysis_credits), 0) INTO v_carry
  FROM user_usage
  WHERE user_id = p_user_id AND period_start < v_period AND paid_analysis_credits > 0;

  IF v_carry > 0 THEN
    UPDATE user_usage
    SET paid_analysis_credits = 0, updated_at = NOW()
    WHERE user_id = p_user_id AND period_start < v_period AND paid_analysis_credits > 0;

    INSERT INTO user_usage (user_id, period_start, paid_analysis_credits)
    VALUES (p_user_id, v_period, v_carry)
    ON CONFLICT (user_id, period_start)
    DO UPDATE SET
      paid_analysis_credits = user_usage.paid_analysis_credits + EXCLUDED.paid_analysis_credits,
      updated_at = NOW();
  END IF;

  SELECT COALESCE(us.tier, 'free'), COALESCE(us.status, 'active')
  INTO v_tier, v_status
  FROM user_subscriptions us
  WHERE us.user_id = p_user_id
  LIMIT 1;

  IF v_tier IS NULL THEN
    v_tier := 'free';
    v_status := 'active';
  END IF;

  SELECT COALESCE(uu.free_analyses_used, 0), COALESCE(uu.paid_analysis_credits, 0)
  INTO v_free_used, v_paid_credits
  FROM user_usage uu
  WHERE uu.user_id = p_user_id AND uu.period_start = v_period
  LIMIT 1;

  IF v_free_used IS NULL THEN v_free_used := 0; END IF;
  IF v_paid_credits IS NULL THEN v_paid_credits := 0; END IF;

  -- Launch grace for accounts from the Free-plan era.
  v_grace := NOW() < TIMESTAMPTZ '2026-12-25 00:00:00+00'
    AND EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = p_user_id AND u.created_at < TIMESTAMPTZ '2026-12-11 00:00:00+00'
    );

  RETURN QUERY SELECT
    v_tier, v_status, v_free_used, v_paid_credits,
    CASE
      WHEN v_tier IN ('pro', 'enterprise') AND v_status IN ('active', 'trialing') THEN TRUE
      WHEN v_status IN ('past_due', 'cancelled') THEN FALSE
      WHEN v_paid_credits > 0 THEN TRUE
      WHEN v_grace THEN TRUE
      WHEN v_free_used < v_free_cap THEN TRUE
      ELSE FALSE
    END,
    CASE
      WHEN v_tier IN ('pro', 'enterprise') AND v_status IN ('active', 'trialing') THEN NULL
      WHEN v_status = 'past_due' THEN 'past_due'
      WHEN v_status = 'cancelled' THEN 'cancelled'
      WHEN v_paid_credits > 0 THEN NULL
      WHEN v_grace THEN NULL
      WHEN v_free_used < v_free_cap THEN NULL
      WHEN v_tier = 'pay_per_analysis' THEN 'no_credits'
      ELSE 'free_limit_reached'
    END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_credit_state(p_user_id uuid)
 RETURNS TABLE(tier character varying, status character varying, is_unlimited boolean, unlimited_until timestamp with time zone, credit_balance integer, total_credits_purchased integer, total_credits_used integer, free_analyses_used integer, free_limit integer, last_topped_up_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_period DATE := DATE_TRUNC('month', NOW())::DATE;
BEGIN
  RETURN QUERY
  WITH sub AS (
    SELECT us.tier, us.status, us.current_period_end, us.cancel_at_period_end
    FROM user_subscriptions us
    WHERE us.user_id = p_user_id
  ),
  cur AS (
    SELECT
      COALESCE(SUM(uu.paid_analysis_credits), 0)::INTEGER AS balance,
      COALESCE(SUM(uu.free_analyses_used), 0)::INTEGER AS free_used,
      COALESCE(SUM(uu.total_analyses_this_period), 0)::INTEGER AS total_used
    FROM user_usage uu
    WHERE uu.user_id = p_user_id AND uu.period_start = v_period
  ),
  totals AS (
    SELECT
      COALESCE(SUM(CASE WHEN ph.credit_delta > 0 THEN ph.credit_delta ELSE 0 END), 0)::INTEGER AS purchased,
      COALESCE(SUM(CASE WHEN ph.credit_delta < 0 THEN -ph.credit_delta ELSE 0 END), 0)::INTEGER AS used,
      MAX(CASE WHEN ph.credit_delta > 0 THEN ph.created_at END) AS last_top_up
    FROM payment_history ph
    WHERE ph.user_id = p_user_id
  )
  SELECT
    COALESCE(sub.tier, 'free')::VARCHAR,
    COALESCE(sub.status, 'active')::VARCHAR,
    (sub.tier IN ('pro', 'enterprise') AND COALESCE(sub.status, 'active') IN ('active', 'trialing'))::BOOLEAN,
    sub.current_period_end,
    GREATEST(COALESCE(cur.balance, 0), 0),
    COALESCE(totals.purchased, 0),
    COALESCE(totals.used, cur.total_used, 0),
    COALESCE(cur.free_used, 0),
    0,  -- free monthly cap, kept in sync with lib/tiers.FREE_MONTHLY_CAP
    totals.last_top_up
  FROM cur
  LEFT JOIN sub ON TRUE
  LEFT JOIN totals ON TRUE;
END;
$function$;
