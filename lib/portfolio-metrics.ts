/**
 * Portfolio metrics, one definition for the API and the UI. Pure module.
 *
 * Bases are explicit because they answer different questions:
 *   grossYieldOnCost        = annual rent / purchase price      (matches the deal analyser)
 *   grossYieldOnValue       = annual rent / current value
 *   netYieldOnCost          = (annual rent − annual running costs) / purchase price
 *                             (excludes finance, like the analyser's net yield)
 *   yieldAfterFinanceOnValue= annual cash flow after mortgage / current value
 *   ltv                     = outstanding loan / current value
 *   equity                  = current value − outstanding loan (may be negative)
 *
 * A ratio with nothing to divide by is null, never NaN or Infinity; the UI
 * shows null as "—".
 */

export interface PortfolioFinance {
  purchase_price: number
  current_value: number
  outstanding_mortgage: number
  monthly_rent: number
  monthly_mortgage: number
  /** Running costs excluding the mortgage, per month. */
  monthly_expenses: number
}

export interface PortfolioMetrics {
  grossYieldOnCost: number | null
  grossYieldOnValue: number | null
  netYieldOnCost: number | null
  yieldAfterFinanceOnValue: number | null
  ltv: number | null
  equity: number
  monthlyCashflow: number
  equityGain: number
  equityGainPct: number | null
}

const n = (v: unknown): number => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const r2 = (x: number) => Math.round(x * 100) / 100
/** a / b as a percentage to 2dp, or null when b is not a positive number. */
export function pct(a: number, b: number): number | null {
  if (!(b > 0) || !Number.isFinite(a)) return null
  return r2((a / b) * 100)
}

export function portfolioMetrics(f: PortfolioFinance): PortfolioMetrics {
  const price = n(f.purchase_price)
  const value = n(f.current_value)
  const loan = n(f.outstanding_mortgage)
  const annualRent = n(f.monthly_rent) * 12
  const annualCosts = n(f.monthly_expenses) * 12
  const monthlyCashflow = n(f.monthly_rent) - n(f.monthly_mortgage) - n(f.monthly_expenses)
  return {
    grossYieldOnCost: pct(annualRent, price),
    grossYieldOnValue: pct(annualRent, value),
    netYieldOnCost: pct(annualRent - annualCosts, price),
    yieldAfterFinanceOnValue: pct(monthlyCashflow * 12, value),
    ltv: pct(loan, value),
    equity: r2(value - loan),
    monthlyCashflow: r2(monthlyCashflow),
    equityGain: r2(value - price),
    equityGainPct: pct(value - price, price),
  }
}

/** Stored derived columns on portfolio_properties. Missing ratios are stored as 0. */
export function portfolioSnapshot(f: PortfolioFinance) {
  const m = portfolioMetrics(f)
  return {
    gross_yield: m.grossYieldOnCost ?? 0,
    net_yield: m.netYieldOnCost ?? 0,
    monthly_cashflow: m.monthlyCashflow,
    ltv: m.ltv ?? 0,
    equity: m.equity,
    equity_gain: m.equityGain,
    equity_gain_percent: m.equityGainPct ?? 0,
  }
}

/** The finance inputs of a stored row, coerced to numbers. */
export function financeOf(row: Partial<Record<keyof PortfolioFinance, unknown>>): PortfolioFinance {
  return {
    purchase_price: n(row.purchase_price),
    current_value: n(row.current_value),
    outstanding_mortgage: n(row.outstanding_mortgage),
    monthly_rent: n(row.monthly_rent),
    monthly_mortgage: n(row.monthly_mortgage),
    monthly_expenses: n(row.monthly_expenses),
  }
}

export interface PortfolioTotals {
  totalProperties: number
  totalValue: number
  totalCost: number
  totalDebt: number
  totalEquity: number
  monthlyRent: number
  monthlyCashflow: number
  grossYieldOnCost: number | null
  grossYieldOnValue: number | null
  ltv: number | null
}

export function portfolioTotals(rows: readonly PortfolioFinance[]): PortfolioTotals {
  const sum = (k: keyof PortfolioFinance) => rows.reduce((s, p) => s + n(p[k]), 0)
  const totalValue = sum("current_value")
  const totalCost = sum("purchase_price")
  const totalDebt = sum("outstanding_mortgage")
  const monthlyRent = sum("monthly_rent")
  const monthlyCashflow = monthlyRent - sum("monthly_mortgage") - sum("monthly_expenses")
  return {
    totalProperties: rows.length,
    totalValue,
    totalCost,
    totalDebt,
    totalEquity: totalValue - totalDebt,
    monthlyRent,
    monthlyCashflow: r2(monthlyCashflow),
    grossYieldOnCost: pct(monthlyRent * 12, totalCost),
    grossYieldOnValue: pct(monthlyRent * 12, totalValue),
    ltv: pct(totalDebt, totalValue),
  }
}

/** "6.00%" or "—" for a missing ratio. */
export function formatPct(v: number | null | undefined, dp = 2): string {
  return v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toFixed(dp)}%`
}

const PREFILL_NUMBERS = [
  "purchase_price", "current_value", "outstanding_mortgage", "mortgage_rate",
  "monthly_rent", "monthly_mortgage", "monthly_expenses", "bedrooms",
] as const
const PREFILL_STRINGS = ["address", "postcode", "strategy", "mortgage_type", "property_type"] as const

/** Parse the ?prefill= JSON the analyser sends. Unknown keys and bad values are dropped. */
export function parsePortfolioPrefill(raw: string | null): Record<string, string | number> | null {
  if (!raw) return null
  let obj: unknown
  try {
    obj = JSON.parse(raw)
  } catch {
    return null
  }
  if (!obj || typeof obj !== "object") return null
  const src = obj as Record<string, unknown>
  const out: Record<string, string | number> = {}
  for (const k of PREFILL_NUMBERS) {
    const v = Number(src[k])
    if (src[k] !== undefined && src[k] !== null && src[k] !== "" && Number.isFinite(v) && v >= 0) out[k] = v
  }
  for (const k of PREFILL_STRINGS) {
    if (typeof src[k] === "string" && (src[k] as string).length <= 200) out[k] = src[k] as string
  }
  if (typeof src.analysis_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(src.analysis_id)) {
    out.analysis_id = src.analysis_id
  }
  return Object.keys(out).length ? out : null
}
