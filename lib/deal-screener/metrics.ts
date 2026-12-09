/**
 * Screener metrics — deliberately NOT the analyser engine.
 *
 * Gross yield is the industry-standard asking-price / annual-rent ratio.
 * Est. net yield (quick screen) deducts one fixed, documented cost
 * allowance (QUICK_SCREEN_COST_ALLOWANCE) so the Screener does not rank
 * deals more optimistically than the full analysis.
 * Simple cashflow is rent minus interest-only mortgage on a fixed LTV/rate.
 * No SDLT, refurb, finance in net yield, or per-deal costs — those live in
 * lib/calculations.ts and must not be imported here.
 */

export const SIMPLE_CASHFLOW_LTV = 0.75
export const SIMPLE_CASHFLOW_ANNUAL_RATE = 0.05

/**
 * Default running-cost allowance for the quick net yield. Percentages are
 * fractions of gross annual rent; insurance is a flat annual figure.
 * These are screening assumptions, not market data: the full analysis
 * uses the user's own costs.
 */
export const QUICK_SCREEN_COST_ALLOWANCE = {
  managementPct: 0.10,
  maintenancePct: 0.05,
  voidsPct: 0.04,
  insuranceAnnual: 400,
} as const

/** Shown next to the quick net yield wherever it is displayed. */
export const QUICK_SCREEN_ASSUMPTIONS =
  "Est. net yield (quick screen) assumes management 10%, maintenance 5% " +
  "and voids 4% of rent, plus insurance £400/yr. Before mortgage costs. " +
  "Run the full analysis for your own figures."

export interface SimpleMetricsInput {
  price: number
  monthlyRent: number | null | undefined
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Gross yield % = (monthlyRent × 12) / price × 100.
 * Returns null when rent or price is missing / non-positive — the
 * screener never invents a rent.
 */
export function simpleGrossYield(
  price: number,
  monthlyRent: number | null | undefined,
): number | null {
  if (!(price > 0) || monthlyRent == null || !(monthlyRent > 0)) return null
  return round2(((monthlyRent * 12) / price) * 100)
}

/**
 * Est. net yield % (quick screen) =
 *   (rent × 12 × (1 − management − maintenance − voids) − insurance) / price × 100.
 * Before finance. Same null rules as gross yield. Can be negative for a
 * very low rent; always below gross yield for any positive rent.
 */
export function quickNetYield(
  price: number,
  monthlyRent: number | null | undefined,
): number | null {
  if (!(price > 0) || monthlyRent == null || !(monthlyRent > 0)) return null
  const a = QUICK_SCREEN_COST_ALLOWANCE
  const annualRent = monthlyRent * 12
  const net =
    annualRent * (1 - a.managementPct - a.maintenancePct - a.voidsPct) -
    a.insuranceAnnual
  return round2((net / price) * 100)
}

/**
 * Simple monthly cashflow = rent − (price × 75% LTV × 5% / 12).
 * Interest-only heuristic for a fast screen, not a mortgage quote.
 */
export function simpleMonthlyCashflow(
  price: number,
  monthlyRent: number | null | undefined,
): number | null {
  if (monthlyRent == null || !(monthlyRent > 0)) return null
  if (!(price > 0)) return round2(monthlyRent)
  const monthlyInterest =
    (price * SIMPLE_CASHFLOW_LTV * SIMPLE_CASHFLOW_ANNUAL_RATE) / 12
  return round2(monthlyRent - monthlyInterest)
}

export function computeScreenMetrics(input: SimpleMetricsInput) {
  return {
    grossYield: simpleGrossYield(input.price, input.monthlyRent),
    netYieldQuick: quickNetYield(input.price, input.monthlyRent),
    simpleCashflow: simpleMonthlyCashflow(input.price, input.monthlyRent),
  }
}
