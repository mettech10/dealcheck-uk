/**
 * Serviced accommodation seasonality and revenue range (P3-05). Pure.
 *
 * Seasonal revenue: with a monthly curve (AirROI occupancy % and ADR per
 * calendar month), annual revenue = Σ_m 30.4 × occ_m × adr_m. Months that
 * are missing or invalid are filled with the average of the months present
 * (and reported in `filledMonths`). With no valid month the caller keeps
 * the flat model (nightly rate × occupancy × 30) and shows a
 * "flat assumption" badge.
 *
 * Range: per comparable listing, annual revenue = 365 × occ × adr; low /
 * base / high are its p25 / p50 / p75 (type-7 percentiles). Cash flow at
 * each level re-applies the deal's own cost structure: percentage costs
 * (platform, management, maintenance) scale with revenue, the rest is fixed.
 */

export const DAYS_PER_MONTH = 30.4

export interface SaMonth {
  /** Calendar month 1–12. */
  month: number
  /** Occupancy for the month, % (0–100). */
  occupancyPct: number
  /** Average daily rate for the month, £. */
  adr: number
}

export interface SaSeasonalRevenue {
  annual: number
  monthlyAverage: number
  months: Array<{ month: number; revenue: number; filled: boolean }>
  filledMonths: number[]
}

const valid = (m: SaMonth) =>
  Number.isInteger(m.month) && m.month >= 1 && m.month <= 12 &&
  Number.isFinite(m.occupancyPct) && m.occupancyPct >= 0 && m.occupancyPct <= 100 &&
  Number.isFinite(m.adr) && m.adr >= 0

export function monthRevenue(occupancyPct: number, adr: number): number {
  return DAYS_PER_MONTH * (occupancyPct / 100) * adr
}

/** Seasonal annual revenue, or null when the curve has no valid month. */
export function seasonalRevenue(curve: SaMonth[] | undefined | null): SaSeasonalRevenue | null {
  if (!curve?.length) return null
  const byMonth = new Map<number, number>()
  for (const m of curve) if (valid(m) && !byMonth.has(m.month)) byMonth.set(m.month, monthRevenue(m.occupancyPct, m.adr))
  if (byMonth.size === 0) return null
  const avg = [...byMonth.values()].reduce((s, v) => s + v, 0) / byMonth.size
  const months = Array.from({ length: 12 }, (_, i) => {
    const r = byMonth.get(i + 1)
    return { month: i + 1, revenue: Math.round((r ?? avg) * 100) / 100, filled: r === undefined }
  })
  const annual = Math.round(months.reduce((s, m) => s + m.revenue, 0) * 100) / 100
  return {
    annual,
    monthlyAverage: Math.round((annual / 12) * 100) / 100,
    months,
    filledMonths: months.filter((m) => m.filled).map((m) => m.month),
  }
}

function percentile(sorted: number[], q: number): number {
  const h = (sorted.length - 1) * q
  const lo = Math.floor(h)
  const hi = Math.min(lo + 1, sorted.length - 1)
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo])
}

export interface SaRangeLevel {
  annualRevenue: number
  monthlyRevenue: number
  monthlyCashFlow: number
}

export interface SaRevenueRange {
  n: number
  low: SaRangeLevel
  base: SaRangeLevel
  high: SaRangeLevel
}

/**
 * Low / base / high from comparable listings. `pctCosts` is the share of
 * revenue paid as platform + management + maintenance fees; `fixedMonthly`
 * is every other monthly cost (cleaning, utilities, insurance, rent or
 * mortgage). Needs at least 3 comps.
 */
export function saRevenueRange(
  comps: Array<{ occupancyPct: number; adr: number }>,
  costs: { pctCosts: number; fixedMonthly: number },
): SaRevenueRange | null {
  const revs = comps
    .filter((c) => Number.isFinite(c.adr) && c.adr > 0 && Number.isFinite(c.occupancyPct) && c.occupancyPct > 0 && c.occupancyPct <= 100)
    .map((c) => 365 * (c.occupancyPct / 100) * c.adr)
    .sort((a, b) => a - b)
  if (revs.length < 3) return null
  const level = (annual: number): SaRangeLevel => {
    const monthly = annual / 12
    return {
      annualRevenue: Math.round(annual),
      monthlyRevenue: Math.round(monthly),
      monthlyCashFlow: Math.round(monthly * (1 - costs.pctCosts) - costs.fixedMonthly),
    }
  }
  return { n: revs.length, low: level(percentile(revs, 0.25)), base: level(percentile(revs, 0.5)), high: level(percentile(revs, 0.75)) }
}

export const SA_RULES_SOURCE =
  "https://www.gov.uk/guidance/letting-out-a-self-catering-holiday-home-in-england-rules-and-regulations"
