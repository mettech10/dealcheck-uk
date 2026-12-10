/**
 * Pricing helpers: Pro billed monthly or yearly, and the Stripe line item
 * for each purchasable plan. Pure: no I/O, safe in the browser and on the
 * server.
 *
 * Prices live in lib/tiers.ts. Yearly Pro is derived from the monthly
 * price (12 months for the price of ANNUAL_MONTHS_CHARGED), so the two
 * can't drift apart: £19.99 × 10 = £199.90 a year.
 */

import { TIERS_BY_ID, type TierId } from "@/lib/tiers"

export type BillingInterval = "month" | "year"

/** Yearly plan = 12 months for the price of 10 ("2 months free"). */
export const ANNUAL_MONTHS_CHARGED = 10

/** Can this tier be bought on this interval? Only Pro has a yearly plan. */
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
  /** Yearly only: what a month works out at, and the saving vs 12 × monthly. */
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
    period: "year",
    monthlyEquivalent: formatGbp(Math.round(annual / 12)),
    savingPence: saving,
    saving: formatGbp(saving),
  }
}

/** Short label for emails, e.g. "£19.99/month" or "£199.90/year". */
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
  /** Inline price used when no price id is configured. */
  inline: {
    name: string
    description: string
    unitAmount: number
    recurring?: { interval: BillingInterval }
  }
}

/**
 * Stripe plan for a purchase. Returns an error when the combination isn't
 * sold (e.g. yearly pay-per-analysis). A yearly purchase never falls back
 * to the monthly price id: without NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL it
 * uses an inline £199.90/year price.
 */
export function checkoutPlan(
  tierId: TierId,
  interval: BillingInterval,
  env: PriceEnv,
): CheckoutPlan | { error: string } {
  if (!intervalAvailable(tierId, interval)) {
    return { error: `${tierId} is not sold on a ${interval}ly basis` }
  }
  const quote = priceFor(tierId, interval)!
  if (tierId === "pay_per_analysis") {
    return {
      mode: "payment",
      interval: "month",
      priceId: env.NEXT_PUBLIC_STRIPE_PRICE_PAY_PER_DEAL ?? env.STRIPE_PRICE_ID_PAY_PER_DEAL,
      inline: {
        name: "Metalyzi Pay Per Analysis",
        description: "One full property deal analysis · all strategies · AI insights · PDF export",
        unitAmount: quote.amountPence,
      },
    }
  }
  return {
    mode: "subscription",
    interval,
    priceId:
      interval === "year"
        ? env.NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL ?? env.STRIPE_PRICE_ID_PRO_ANNUAL
        : env.NEXT_PUBLIC_STRIPE_PRICE_PRO ?? env.STRIPE_PRICE_ID_PRO,
    inline: {
      name: interval === "year" ? "Metalyzi Pro (yearly)" : "Metalyzi Pro",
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
