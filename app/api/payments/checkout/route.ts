import Stripe from "stripe"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { TIERS_BY_ID, type TierId } from "@/lib/tiers"
import { checkoutPlan, parseInterval } from "@/lib/pricing"
import { trialForCheckout } from "@/lib/trial"

/**
 * POST /api/payments/checkout
 *
 * Body: { tier: "pay_per_analysis" | "pro", interval?: "month" | "year" }
 *
 * `interval: "year"` is Pro only: £249.90 a year (lib/pricing.ts).
 *
 * Creates a Stripe checkout session and returns { url } for the client to
 * redirect to. Authenticates via Supabase cookies — anonymous callers
 * get 401 (the upgrade modal redirects to /login first).
 *
 * Tier → mode + price mapping comes from TIERS_BY_ID and env-configured
 * Stripe price ids. If no Stripe price id is set for the tier we fall
 * back to inline `price_data` so checkout still works in dev/preview —
 * but in production these env vars MUST be set so Stripe's reporting +
 * lifecycle hooks tie the session back to a real Stripe product.
 *
 * Required env:
 *   STRIPE_SECRET_KEY
 *   NEXT_PUBLIC_SITE_URL                  (default: https://metalyzi.co.uk)
 *   NEXT_PUBLIC_STRIPE_PRICE_PAY_PER_DEAL (recommended)
 *   NEXT_PUBLIC_STRIPE_PRICE_PRO          (recommended)
 *   NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL   (optional; inline £249.90/year price otherwise)
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://metalyzi.co.uk"

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return null
  return new Stripe(key, { apiVersion: "2025-08-27.basil" as Stripe.LatestApiVersion })
}

export async function POST(req: Request) {
  const stripe = getStripeClient()
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe is not configured. Set STRIPE_SECRET_KEY." },
      { status: 503 },
    )
  }

  // ── Authenticate ────────────────────────────────────────────────────
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
  }
  const userId = user.id
  const userEmail = user.email ?? undefined

  // ── Validate tier ───────────────────────────────────────────────────
  let body: { tier?: string; returnTo?: string; analysisId?: string; interval?: string } = {}
  try {
    body = await req.json()
  } catch {
    /* ignore — handled below */
  }
  const tierId = body.tier as TierId | undefined
  if (!tierId || (tierId !== "pay_per_analysis" && tierId !== "pro")) {
    return NextResponse.json(
      { error: "Body must include tier: 'pay_per_analysis' or 'pro'" },
      { status: 400 },
    )
  }
  const tier = TIERS_BY_ID[tierId]
  const plan = checkoutPlan(tierId, parseInterval(body.interval), process.env)
  if ("error" in plan) {
    return NextResponse.json({ error: plan.error }, { status: 400 })
  }

  // Whitelisted return path — only relative paths (open-redirect guard).
  // Echoed into success_url so the post-payment page knows where to
  // send the user if /analyse needs to redirect them onward.
  const rawReturn = (body.returnTo || "").trim()
  const safeReturn =
    rawReturn.startsWith("/") && !rawReturn.startsWith("//") ? rawReturn : ""

  // Optional bind-at-checkout: when the frontend has a saved-analysis
  // id at click time (e.g. "Buy 1 Analysis" rendered on a deal that's
  // already persisted), we ride the id through Stripe metadata so the
  // webhook stores it on payment_history immediately. Pure UUIDv4
  // shape check — webhook validates against saved_analyses by FK.
  const rawAnalysisId = (body.analysisId || "").trim()
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const safeAnalysisId = UUID_RE.test(rawAnalysisId) ? rawAnalysisId : ""

  // ── Find or create Stripe customer ──────────────────────────────────
  // For Pro we want the same Stripe customer across renewals so invoices
  // and the billing portal hang off one record. For PPA we don't need
  // it but we still link by email so the same person sees a consistent
  // payment history.
  let customerId: string | undefined
  try {
    // Reuse existing customer record if we have one in user_subscriptions
    const admin = createAdminClient()
    const { data: existing } = await admin
      .from("user_subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .maybeSingle()
    customerId = existing?.stripe_customer_id ?? undefined
    if (!customerId && userEmail) {
      const found = await stripe.customers.list({ email: userEmail, limit: 1 })
      customerId = found.data[0]?.id
    }
    if (!customerId && userEmail) {
      const created = await stripe.customers.create({
        email: userEmail,
        metadata: { user_id: userId },
      })
      customerId = created.id
    }
  } catch (e) {
    console.warn("[payments/checkout] customer lookup/create failed:", e)
    // Non-fatal — Stripe will create a guest customer at checkout.
  }

  // ── Build line item ─────────────────────────────────────────────────
  // Prefer the configured price id (lets Stripe reporting tie to the
  // canonical Product), but only if Stripe says it charges exactly the
  // amount in lib/tiers.ts on the right interval. A stale id (e.g. still
  // the old £19.99 / £2.99 price after a price change) is ignored, so the
  // customer is always charged what the site shows.
  let usePriceId = plan.priceId
  if (usePriceId) {
    try {
      const price = await stripe.prices.retrieve(usePriceId)
      const amountOk = price.unit_amount === plan.inline.unitAmount && price.currency === "gbp"
      const intervalOk = plan.inline.recurring
        ? price.recurring?.interval === plan.inline.recurring.interval
        : !price.recurring
      if (!amountOk || !intervalOk || !price.active) {
        console.warn("[payments/checkout] configured price id does not match the site price; using inline price", {
          priceId: usePriceId,
          stripeAmount: price.unit_amount,
          siteAmount: plan.inline.unitAmount,
        })
        usePriceId = undefined
      }
    } catch (e) {
      console.warn("[payments/checkout] could not read configured price id; using inline price", e)
      usePriceId = undefined
    }
  }

  // ── Free trial (Pro only) ───────────────────────────────────────────
  // 14 days for new users; legacy Free users run to the end of their
  // no-card window; no second trial for anyone who has subscribed before.
  let trialData: { trial_period_days?: number; trial_end?: number } = {}
  if (tierId === "pro") {
    let hadSubscriptionBefore = false
    if (customerId) {
      try {
        const prior = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 1 })
        hadSubscriptionBefore = prior.data.length > 0
      } catch (e) {
        // Can't tell: no trial is the safe side for revenue but the
        // wrong side for a new customer. Assume none and log.
        console.warn("[payments/checkout] prior subscription lookup failed:", e)
      }
    }
    const trial = trialForCheckout({ userCreatedAt: user.created_at, hadSubscriptionBefore })
    if (trial.kind === "days") trialData = { trial_period_days: trial.days }
    if (trial.kind === "until") trialData = { trial_end: Math.floor(trial.end.getTime() / 1000) }
  }

  const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = usePriceId
    ? { price: usePriceId, quantity: 1 }
    : {
        price_data: {
          currency: "gbp",
          product_data: { name: plan.inline.name, description: plan.inline.description },
          unit_amount: plan.inline.unitAmount,
          ...(plan.inline.recurring ? { recurring: plan.inline.recurring } : {}),
        },
        quantity: 1,
      }

  // ── Create checkout session ─────────────────────────────────────────
  try {
    const session = await stripe.checkout.sessions.create({
      mode: plan.mode,
      payment_method_types: ["card"],
      line_items: [lineItem],
      ...(customerId
        ? { customer: customerId }
        : userEmail
          ? { customer_email: userEmail }
          : {}),
      // Tier-specific identifiers carried on the session so the webhook
      // can route the event to the right code path AND reconcile back to
      // the right Supabase user without depending on email matching.
      metadata: {
        user_id: userId,
        tier: tier.id,
        // Empty string when not bind-at-checkout — webhook treats
        // both "" and missing as "floating credit".
        analysis_id: safeAnalysisId,
        billing_interval: plan.interval,
      },
      ...(tierId === "pro"
        ? {
            subscription_data: {
              metadata: { user_id: userId, tier: tier.id, billing_interval: plan.interval },
              ...trialData,
            },
            // Card is always taken up front, trial or not.
            payment_method_collection: "always" as const,
          }
        : {}),
      // Both PPA and Pro now land on /payment-success — that page
      // verifies the session, shows a 3-second confirmation, and
      // routes onward to returnTo (or /analyse / /account for PPA /
      // Pro respectively). Single landing reduces the support
      // surface and gives the user a clear receipt step they can
      // see, instead of dumping them on /analyse with stale query
      // params they have to mentally decode.
      success_url:
        tierId === "pro"
          ? `${SITE_URL}/payment-success?session_id={CHECKOUT_SESSION_ID}&returnTo=${encodeURIComponent(safeReturn || "/account")}`
          : `${SITE_URL}/payment-success?session_id={CHECKOUT_SESSION_ID}&returnTo=${encodeURIComponent(safeReturn || "/analyse")}`,
      cancel_url: safeReturn
        ? `${SITE_URL}${safeReturn}${safeReturn.includes("?") ? "&" : "?"}payment=cancelled`
        : `${SITE_URL}/?payment=cancelled#pricing`,
      allow_promotion_codes: true,
    })

    if (!session.url) {
      return NextResponse.json(
        { error: "Stripe did not return a checkout URL" },
        { status: 502 },
      )
    }
    return NextResponse.json({ url: session.url, id: session.id })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown stripe error"
    console.error("[payments/checkout] stripe.checkout.sessions.create failed:", msg)
    return NextResponse.json({ error: msg }, { status: 502 })
  }
}
