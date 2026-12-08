/**
 * Single source of truth for Metalyzi subscription tiers.
 *
 * Consumed by:
 *  - components/landing/pricing.tsx   (marketing pricing section)
 *  - app/pricing/page.tsx              (dedicated /pricing route)
 *  - app/account/page.tsx              (user-facing tier + usage display)
 *  - lib/usageGate.ts                   (server-side tier enforcement)
 *  - app/api/payments/checkout/route.ts (maps tier id → Stripe price + mode)
 *  - lib/paymentEmails.ts               (tier-specific email templates)
 *
 * 2026-12 pricing: there is no free plan.
 *  - trial              → 7 days free from sign-up, full access (unlimited
 *                         analyses, PDF export, saved deals). No card.
 *  - pay_per_analysis   → £5 each (one-time), PDF + save for that deal
 *  - pro                → £24.99 / month recurring, unlimited everything
 *  - enterprise         → bespoke pricing (mailto: CTA); same frontend
 *                         gating as Pro
 *  - free               → not sold. The state of an account whose trial
 *                         has ended and that hasn't paid: no analyses.
 *
 * The trial window and the 'trial' tier are computed by the get_user_tier
 * and get_user_credit_state Supabase RPCs (see
 * supabase/migrations/20261208_seven_day_trial.sql). The stored
 * user_subscriptions.tier is never 'trial'.
 */

export type TierId = "free" | "trial" | "pay_per_analysis" | "pro" | "enterprise"

/** Length of the free trial every new account gets. Keep in sync with
 *  user_trial_ends_at() in supabase/migrations/20261208_seven_day_trial.sql. */
export const TRIAL_DAYS = 7

/** Prices in pence, used by Stripe checkout fallbacks and webhooks. */
export const PAY_PER_ANALYSIS_PENCE = 500
export const PRO_MONTHLY_PENCE = 2499
export const PAY_PER_ANALYSIS_GBP = PAY_PER_ANALYSIS_PENCE / 100
export const PRO_MONTHLY_GBP = PRO_MONTHLY_PENCE / 100
/** "£5", "£24.99" — for copy. */
export const PAY_PER_ANALYSIS_LABEL = "£5"
export const PRO_MONTHLY_LABEL = "£24.99"

export interface TierFeature {
  text: string
  /** When true, render as a locked/grey item. */
  locked?: boolean
}

export interface Tier {
  id: TierId
  name: string
  description: string
  /** Numeric price for Stripe-backed tiers. Omitted for enterprise. */
  price?: string
  period?: string
  /** Custom price display string (overrides price + period); used by
   *  enterprise ("Custom pricing"). */
  priceLabel?: string
  cta: string
  href?: string
  highlighted?: boolean
  badge?: string
  features: TierFeature[]
  footnote?: string
  /** Free monthly analyses. 0 everywhere since the 2026-12 pricing. */
  freeAnalysesPerMonth?: number
  /** Strategies unlocked at this tier. */
  strategies: ReadonlyArray<"btl" | "hmo" | "brr" | "flip" | "r2sa" | "development">
  /** Feature flags evaluated by usage gate / UI. */
  unlocks: {
    aiAreaAnalysis: boolean
    pdfExport: boolean
    marketComparables: boolean
    spareroomListings: boolean
    airroiSaData: boolean
    sensitivityAnalysis: boolean
    fiveYearProjection: boolean
    regionalBenchmarks: boolean
  }
}

const ALL_STRATEGIES = ["btl", "hmo", "brr", "flip", "r2sa", "development"] as const

const ALL_UNLOCKS: Tier["unlocks"] = {
  aiAreaAnalysis: true,
  pdfExport: true,
  marketComparables: true,
  spareroomListings: true,
  airroiSaData: true,
  sensitivityAnalysis: true,
  fiveYearProjection: true,
  regionalBenchmarks: true,
}

/** 7-day free trial — every new account starts here. Full Pro access. */
const TRIAL: Tier = {
  id: "trial",
  name: "Free Trial",
  description: `Everything in Pro, free for ${TRIAL_DAYS} days`,
  price: "0",
  period: `for ${TRIAL_DAYS} days`,
  cta: `Start ${TRIAL_DAYS}-Day Free Trial`,
  href: "/signup",
  badge: "No card needed",
  freeAnalysesPerMonth: 0,
  strategies: ALL_STRATEGIES,
  unlocks: ALL_UNLOCKS,
  features: [
    { text: "Unlimited deal analyses for 7 days" },
    { text: "All 6 strategies (BTL, HMO, BRRRR, Flip, SA, Development)" },
    { text: "AI area analysis" },
    { text: "Market comparables with photos" },
    { text: "SpareRoom room listings (HMO)" },
    { text: "Airroi SA market data" },
    { text: "Article 4 check" },
    { text: "Sensitivity analysis & 5-year projections" },
    { text: "Live regional benchmarks & deal score" },
    { text: "PDF report export" },
    { text: "Saved deals" },
  ],
  footnote: `Then ${PAY_PER_ANALYSIS_LABEL} per analysis or ${PRO_MONTHLY_LABEL}/month`,
}

/** Trial over, nothing bought: the account can still sign in and use the
 *  free calculators, but can't run analyses. Not shown on pricing pages. */
const FREE: Tier = {
  id: "free",
  name: "Trial ended",
  description: "Choose Pay Per Analysis or Pro to keep analysing",
  price: "0",
  period: "",
  cta: "Choose a plan",
  href: "/#pricing",
  freeAnalysesPerMonth: 0,
  strategies: ALL_STRATEGIES,
  unlocks: { ...ALL_UNLOCKS, pdfExport: false },
  features: [
    { text: "SDLT calculator (unlimited, no login)" },
    { text: "Personal vs Ltd Co calculator (unlimited, no login)" },
    { text: "Deal analyses", locked: true },
    { text: "PDF report export", locked: true },
    { text: "Saved deals history", locked: true },
  ],
}

const PAY_PER_ANALYSIS: Tier = {
  id: "pay_per_analysis",
  name: "Pay Per Analysis",
  description: "One full analysis, no monthly commitment",
  price: "5",
  period: "per analysis",
  cta: "Buy 1 Analysis",
  badge: "No subscription",
  strategies: ["btl", "hmo", "brr", "flip", "r2sa", "development"],
  unlocks: {
    aiAreaAnalysis: true,
    pdfExport: true,
    marketComparables: true,
    spareroomListings: true,
    airroiSaData: true,
    sensitivityAnalysis: true,
    fiveYearProjection: true,
    regionalBenchmarks: true,
  },
  features: [
    { text: "One full analysis, every strategy and data source" },
    { text: "PDF report export for this analysis" },
    { text: "Save this deal (1 deal per purchase)" },
    { text: "Deal comparison: up to 3 deals" },
  ],
  footnote: "One-off · unlocks PDF + save for a single deal",
}

const PRO: Tier = {
  id: "pro",
  name: "Pro",
  description: "Unlimited analyses for serious investors",
  price: "24.99",
  period: "per month",
  cta: "Go Pro",
  highlighted: true,
  strategies: ["btl", "hmo", "brr", "flip", "r2sa", "development"],
  unlocks: {
    aiAreaAnalysis: true,
    pdfExport: true,
    marketComparables: true,
    spareroomListings: true,
    airroiSaData: true,
    sensitivityAnalysis: true,
    fiveYearProjection: true,
    regionalBenchmarks: true,
  },
  features: [
    { text: "Everything in Pay Per Analysis" },
    { text: "Unlimited deal analyses" },
    { text: "PDF export on every analysis" },
    { text: "Saved deals (unlimited)" },
    { text: "Portfolio tracker: unlimited properties" },
    { text: "Portfolio summary PDF export" },
    { text: "Deal comparison: 3 deals + PDF export" },
    { text: "Priority support" },
    { text: "Early access to new features" },
  ],
  footnote: "Billed monthly · cancel anytime",
}

const ENTERPRISE: Tier = {
  id: "enterprise",
  name: "Enterprise",
  description: "Teams, white-label, custom integrations",
  priceLabel: "Custom pricing",
  cta: "Contact Us",
  strategies: ["btl", "hmo", "brr", "flip", "r2sa", "development"],
  unlocks: {
    aiAreaAnalysis: true,
    pdfExport: true,
    marketComparables: true,
    spareroomListings: true,
    airroiSaData: true,
    sensitivityAnalysis: true,
    fiveYearProjection: true,
    regionalBenchmarks: true,
  },
  features: [
    { text: "Everything in Pro" },
    { text: "Team seats" },
    { text: "API access" },
    { text: "White-label reports" },
    { text: "Custom integrations" },
    { text: "Dedicated account manager" },
    { text: "Volume pricing" },
  ],
  footnote: "Quote within 24 hours",
}

/** The plans shown on pricing pages, in order. */
export const TIERS = [TRIAL, PAY_PER_ANALYSIS, PRO, ENTERPRISE] as const

export const TIERS_BY_ID: Record<TierId, Tier> = {
  free: FREE,
  trial: TRIAL,
  pay_per_analysis: PAY_PER_ANALYSIS,
  pro: PRO,
  enterprise: ENTERPRISE,
}

/** Server-side tier-from-string normaliser. Falls through to free. */
export function tierFromId(raw: string | null | undefined): Tier {
  if (!raw) return FREE
  return TIERS_BY_ID[raw as TierId] ?? FREE
}

/** Helper for UI gates — does a strategy require an upgrade for this tier? */
export function strategyRequiresUpgrade(tierId: TierId, strategy: string): boolean {
  const tier = TIERS_BY_ID[tierId] ?? FREE
  return !tier.strategies.includes(strategy as Tier["strategies"][number])
}

/** Free analyses a month. 0: there's no free plan, only the trial. */
export const FREE_MONTHLY_CAP = 0

/** Tiers that can run unlimited analyses with every feature. */
export function isUnlimitedTier(tierId: TierId | string | null | undefined): boolean {
  return tierId === "trial" || tierId === "pro" || tierId === "enterprise"
}

/** Whole days left in a trial ending at `endsAt` (ISO). 0 once it's over. */
export function trialDaysLeft(endsAt: string | null | undefined, now: Date = new Date()): number {
  if (!endsAt) return 0
  const ms = Date.parse(endsAt) - now.getTime()
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0
}
