-- ─────────────────────────────────────────────────────────────────────────
-- 20261208 — replace the Free plan with a 7-day free trial
-- ─────────────────────────────────────────────────────────────────────────
--
-- Pricing change (2026-12):
--   * There is no free plan any more. The "3 free analyses every month"
--     quota is gone.
--   * Every account gets a 7-day free trial with full access: unlimited
--     analyses, PDF export, saved deals. No card needed.
--   * When the trial ends the user pays: Pay Per Analysis (£5 each) or
--     Pro (£24.99/month).
--
-- How it works:
--   * The trial ends 7 days after the account was created
--     (auth.users.created_at), unless user_trials holds an explicit end
--     date for that user.
--   * Every account that exists when this migration runs is backfilled
--     into user_trials with an end date 7 days from now, so current free
--     users get a full week instead of being locked out the moment this
--     ships. Admins can extend a trial by updating user_trials.
--   * get_user_tier and get_user_credit_state report tier = 'trial' while
--     the trial is running (for any account that isn't Pro/Enterprise),
--     and return trial_ends_at so the UI can show days left. The stored
--     user_subscriptions.tier is never set to 'trial'.
--   * Unspent paid credits are kept and not consumed during the trial
--     (the app treats 'trial' like Pro when recording usage).
--   * free_limit is now 0: after the trial, analyses need a paid credit
--     or Pro. limit_reason 'trial_ended' replaces 'free_limit_reached'.
--
-- Both RPCs change their RETURNS TABLE shape (new trial_ends_at column),
-- so they're dropped and recreated, then locked to service_role again as
-- in 20260613_lock_down_credit_rpcs.sql.
--
-- Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────

-- ── 1. Trial table ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_trials (
  user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  trial_ends_at TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Service role only: RLS on with no policies.
ALTER TABLE public.user_trials ENABLE ROW LEVEL SECURITY;

-- Backfill: everyone who already has an account gets 7 days from today.
INSERT INTO public.user_trials (user_id, trial_ends_at)
SELECT u.id, GREATEST(u.created_at, NOW()) + INTERVAL '7 days'
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

-- ── 2. When does this user's trial end? ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.user_trial_ends_at(p_user_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    (SELECT t.trial_ends_at FROM public.user_trials t WHERE t.user_id = p_user_id),
    (SELECT u.created_at + INTERVAL '7 days' FROM auth.users u WHERE u.id = p_user_id)
  );
$$;

-- ── 3. get_user_tier — the analyse gate ──────────────────────────────────
DROP FUNCTION IF EXISTS public.get_user_tier(uuid);

CREATE FUNCTION public.get_user_tier(p_user_id uuid)
 RETURNS TABLE(
   tier character varying,
   status character varying,
   free_analyses_used integer,
   paid_credits_remaining integer,
   can_analyse boolean,
   limit_reason text,
   trial_ends_at timestamptz
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, auth
AS $function$
DECLARE
  v_tier VARCHAR;
  v_status VARCHAR;
  v_free_used INTEGER := 0;
  v_paid_credits INTEGER := 0;
  v_period DATE;
  v_carry INTEGER := 0;
  v_trial_ends TIMESTAMPTZ;
  v_in_trial BOOLEAN := FALSE;
BEGIN
  v_period := DATE_TRUNC('month', NOW())::DATE;

  -- Carry unspent paid credits into the current period (unchanged from
  -- 20260610_payment_idempotency.sql).
  PERFORM 1
  FROM user_usage
  WHERE user_id = p_user_id
    AND period_start < v_period
    AND paid_analysis_credits > 0
  FOR UPDATE;

  SELECT COALESCE(SUM(paid_analysis_credits), 0) INTO v_carry
  FROM user_usage
  WHERE user_id = p_user_id
    AND period_start < v_period
    AND paid_analysis_credits > 0;

  IF v_carry > 0 THEN
    UPDATE user_usage
    SET paid_analysis_credits = 0,
        updated_at = NOW()
    WHERE user_id = p_user_id
      AND period_start < v_period
      AND paid_analysis_credits > 0;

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

  v_trial_ends := public.user_trial_ends_at(p_user_id);

  -- A running trial gives full access to anyone not already on Pro or
  -- Enterprise, and is reported as tier 'trial'.
  IF NOT (v_tier IN ('pro', 'enterprise') AND v_status IN ('active', 'trialing'))
     AND v_status NOT IN ('past_due', 'cancelled')
     AND v_trial_ends IS NOT NULL
     AND v_trial_ends > NOW() THEN
    v_in_trial := TRUE;
    v_tier := 'trial';
  END IF;

  RETURN QUERY SELECT
    v_tier, v_status, v_free_used, v_paid_credits,
    CASE
      WHEN v_tier IN ('pro', 'enterprise') AND v_status IN ('active', 'trialing') THEN TRUE
      WHEN v_status IN ('past_due', 'cancelled') THEN FALSE
      WHEN v_in_trial THEN TRUE
      WHEN v_paid_credits > 0 THEN TRUE
      ELSE FALSE
    END,
    CASE
      WHEN v_tier IN ('pro', 'enterprise') AND v_status IN ('active', 'trialing') THEN NULL
      WHEN v_status = 'past_due' THEN 'past_due'
      WHEN v_status = 'cancelled' THEN 'cancelled'
      WHEN v_in_trial THEN NULL
      WHEN v_paid_credits > 0 THEN NULL
      WHEN v_tier = 'pay_per_analysis' THEN 'no_credits'
      ELSE 'trial_ended'
    END,
    v_trial_ends;
END;
$function$;

-- ── 4. get_user_credit_state — the UI read ───────────────────────────────
DROP FUNCTION IF EXISTS public.get_user_credit_state(uuid);

CREATE FUNCTION public.get_user_credit_state(p_user_id UUID)
RETURNS TABLE (
  tier                       VARCHAR,
  status                     VARCHAR,
  is_unlimited               BOOLEAN,
  unlimited_until            TIMESTAMPTZ,
  credit_balance             INTEGER,
  total_credits_purchased    INTEGER,
  total_credits_used         INTEGER,
  free_analyses_used         INTEGER,
  free_limit                 INTEGER,
  last_topped_up_at          TIMESTAMPTZ,
  trial_ends_at              TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_period DATE := DATE_TRUNC('month', NOW())::DATE;
  v_trial_ends TIMESTAMPTZ := public.user_trial_ends_at(p_user_id);
BEGIN
  RETURN QUERY
  WITH sub AS (
    SELECT
      us.tier,
      us.status,
      us.current_period_end,
      us.cancel_at_period_end
    FROM user_subscriptions us
    WHERE us.user_id = p_user_id
  ),
  cur AS (
    SELECT
      COALESCE(SUM(uu.paid_analysis_credits), 0)::INTEGER AS balance,
      COALESCE(SUM(uu.free_analyses_used), 0)::INTEGER AS free_used,
      COALESCE(SUM(uu.total_analyses_this_period), 0)::INTEGER AS total_used
    FROM user_usage uu
    WHERE uu.user_id = p_user_id
      AND uu.period_start = v_period
  ),
  totals AS (
    SELECT
      COALESCE(SUM(CASE WHEN ph.credit_delta > 0 THEN ph.credit_delta ELSE 0 END), 0)::INTEGER AS purchased,
      COALESCE(SUM(CASE WHEN ph.credit_delta < 0 THEN -ph.credit_delta ELSE 0 END), 0)::INTEGER AS used,
      MAX(CASE WHEN ph.credit_delta > 0 THEN ph.created_at END) AS last_top_up
    FROM payment_history ph
    WHERE ph.user_id = p_user_id
  ),
  flags AS (
    SELECT
      (sub.tier IN ('pro', 'enterprise') AND COALESCE(sub.status, 'active') = 'active') AS is_pro,
      (
        NOT COALESCE(sub.tier IN ('pro', 'enterprise') AND sub.status IN ('active', 'trialing'), FALSE)
        AND COALESCE(sub.status, 'active') NOT IN ('past_due', 'cancelled')
        AND v_trial_ends IS NOT NULL
        AND v_trial_ends > NOW()
      ) AS in_trial
    FROM (SELECT 1) one
    LEFT JOIN sub ON TRUE
  )
  SELECT
    (CASE WHEN flags.in_trial THEN 'trial' ELSE COALESCE(sub.tier, 'free') END)::VARCHAR,
    COALESCE(sub.status, 'active')::VARCHAR,
    (COALESCE(flags.is_pro, FALSE) OR flags.in_trial)::BOOLEAN,
    CASE WHEN flags.in_trial THEN v_trial_ends ELSE sub.current_period_end END,
    GREATEST(COALESCE(cur.balance, 0), 0),
    COALESCE(totals.purchased, 0),
    COALESCE(totals.used, cur.total_used, 0),
    COALESCE(cur.free_used, 0),
    0,  -- no free monthly quota any more (lib/tiers.FREE_MONTHLY_CAP)
    totals.last_top_up,
    v_trial_ends
  FROM cur
  CROSS JOIN flags
  LEFT JOIN sub ON TRUE
  LEFT JOIN totals ON TRUE;
END;
$$;

-- ── 5. Lock down: service role only (as 20260613) ────────────────────────
DO $$
DECLARE
  fn TEXT;
  fns TEXT[] := ARRAY[
    'public.user_trial_ends_at(uuid)',
    'public.get_user_tier(uuid)',
    'public.get_user_credit_state(uuid)'
  ];
BEGIN
  FOREACH fn IN ARRAY fns LOOP
    IF to_regprocedure(fn) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    END IF;
  END LOOP;
END$$;
