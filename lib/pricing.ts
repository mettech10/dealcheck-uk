/**
 * Pricing helpers: annual billing, the annual-plan flag and the Stripe
 * line item for each purchasable plan. Pure — no I/O, safe in the
 * browser and on the server.
 *
 * Prices themselves live in lib/tiers.ts. This module never changes a
 * price: the annual Pro price is derived (12 months for the price of
 * ANNUAL_MONTHS_CHARGED) and is only offered when the owner turns the
 * flag on, because competitor price points have not been verified yet
 * (brief P3-12 open question).
 *
 * Flag: NEXT_PUBLIC_PRICING_ANNUAL
 *   unset / "off" → monthly only (today's behaviour)
 *   "on"          → everyone sees the Monthly / Annual toggle
 *   "ab"          → half of visitors see it, bucketed by a stable
 *                   per-browser id (no analytics vendor is installed,
 *                   so the bucket is a plain hash, not PostHog)
 */

import { TIERS_BY_ID, type TierId } from "@/lib/tiers"

export type BillingInterval = "month" | "year"

/** Annual plan = 12 months for the price of 10 ("2 months free"). */
export const ANNUAL_MONTHS_CHARGED = 10

export type AnnualFlag = "off" | "on" | "ab"

export function parseAnnualFlag(raw: string | null | undefined): AnnualFlag {
  const v = (raw ?? "").trim().toLowerCase()
  return v === "on" || v === "ab" ? v : "off"
}

/** FNV-1a 32-bit — stable, dependency-free bucketing. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Does this visitor see the annual option? `bucketKey` must be stable per visitor. */
export function annualOfferVisible(flag: AnnualFlag, bucketKey: string | null | undefined): boolean {
  if (flag === "on") return true
  if (flag === "off") return false
  // A/B: without a key we can't bucket consistently, so fall back to control.
  if (!bucketKey) return false
  return fnv1a(`annual-v1:${bucketKey}`) % 2 === 0
}

/** Can this tier be bought on this interval? Only Pro has an annual plan. */
export function intervalAvailable(tierId: TierId, interval: BillingInterval): boolean {
  if (interval === "month") return tierId === "pro" || tierId === "pay_per_analysis"
  return tierId === "pro"
}

function pence(price: string | undefined): number {
  const n = Number(price)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export const formatGbp = (p: number): string => `£${(p / 100).toFixed(2)}`

export interface PriceQuote {
  tierId: TierId
  interval: BillingInterval
  /** Amount charged per billing period, in pence. */
  amountPence: number
  display: string
  period: string
  /** Annual only: what a month works out at, and what you save vs 12 × monthly. */
  monthlyEquivalent?: string
  savingPence?: number
  saving?: string
}

/** Price for a tier and interval, derived from lib/tiers.ts. */
export function priceFor(tierId: TierId, interval: BillingInterval = "month"): PriceQuote | null {
  const tier = TIERS_BY_ID[tierId]
  if (!tier?.price) return null
  const monthly = pence(tier.price)
  if (tierId !== "pro" || interval === "month") {
    return { tierId, interval: "month", amountPence: monthly, display: formatGbp(monthly), period: tier.period ?? "" }
  }
  const annual = monthly * ANNUAL_MONTHS_CHARGED
  const saving = monthly * 12 - annual
  return {
    tierId,
    interval: "year",
    amountPence: annual,
    display: formatGbp(annual),
    period: "per year",
    monthlyEquivalent: formatGbp(Math.round(annual / 12)),
    savingPence: saving,
    saving: formatGbp(saving),
  }
}

/** Short label for emails and buttons, e.g. "£19.99/month" or "£199.90/year". */
export function priceLabel(tierId: TierId, interval: BillingInterval = "month"): string {
  const q = priceFor(tierId, interval)
  if (!q) return ""
  if (tierId === "pay_per_analysis") return `${q.display} one-off`
  return `${q.display}/${q.interval}`
}

export type PriceEnv = Record<string, string | undefined>

export interface CheckoutPlan {
  mode: "payment" | "subscription"
  interval: BillingInterval
  /** Configured Stripe price id, when set. */
  priceId?: string
  /** Inline price used when no price id is configured (dev/preview). */
  inline?: {
    name: string
    description: string
    unitAmount: number
    recurring?: { interval: BillingInterval }
  }
}

/**
 * Stripe plan for a purchase. Returns an error string when the
 * combination isn't sold (e.g. annual pay-per-analysis, or annual while
 * the flag is off — the server refuses even if a client sends it).
 */
export function checkoutPlan(
  tierId: TierId,
  interval: BillingInterval,
  env: PriceEnv,
): CheckoutPlan | { error: string } {
  if (!intervalAvailable(tierId, interval)) {
    return { error: `${tierId} is not sold on a ${interval}ly basis` }
  }
  if (interval === "year" && parseAnnualFlag(env.NEXT_PUBLIC_PRICING_ANNUAL) === "off") {
    return { error: "Annual billing is not available" }
  }
  const quote = priceFor(tierId, interval)!
  if (tierId === "pay_per_analysis") {
    const priceId = env.NEXT_PUBLIC_STRIPE_PRICE_PAY_PER_DEAL ?? env.STRIPE_PRICE_ID_PAY_PER_DEAL
    return priceId
      ? { mode: "payment", interval: "month", priceId }
      : {
          mode: "payment",
          interval: "month",
          inline: {
            name: "Metalyzi Deal Pack",
            description:
              "One property deal analysis with the PDF investor pack (assumptions, evidence & sources, sensitivities) and save",
            unitAmount: quote.amountPence,
          },
        }
  }
  const priceId =
    interval === "year"
      ? env.NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL ?? env.STRIPE_PRICE_ID_PRO_ANNUAL
      : env.NEXT_PUBLIC_STRIPE_PRICE_PRO ?? env.STRIPE_PRICE_ID_PRO
  return priceId
    ? { mode: "subscription", interval, priceId }
    : {
        mode: "subscription",
        interval,
        inline: {
          name: interval === "year" ? "Metalyzi Pro (annual)" : "Metalyzi Pro",
          description:
            interval === "year"
              ? "Unlimited deal analyses · all strategies · billed yearly, 2 months free"
              : "Unlimited deal analyses · all strategies · cancel anytime",
          unitAmount: quote.amountPence,
          recurring: { interval },
        },
      }
}

export const parseInterval = (raw: unknown): BillingInterval => (raw === "year" ? "year" : "month")
