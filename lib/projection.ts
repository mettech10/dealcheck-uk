/**
 * 5-year projection. Pure module, no imports from the app.
 *
 * Year n = 1..5, with gR rent growth, gC cost growth, gV capital growth:
 *   rent_n      = income₁ × (1+gR)^(n−1)            (income₁ already net of voids)
 *   costs_n     = rentLinkedCosts₁ × (1+gR)^(n−1)    (management, platform fees…:
 *                                                     they are a % of rent)
 *               + otherCosts₁ × (1+gC)^(n−1)
 *   mortgage_n  = 12 × monthly payment (constant: interest-only or annuity)
 *   balance_n   = interest-only: loan
 *                 repayment: B₀(1+i)^{12n} − P((1+i)^{12n} − 1)/i,  i = rate/12
 *   cashflow_n  = rent_n − costs_n − mortgage_n
 *   value_n     = value₀ × (1+gV)^n
 *   equity_n    = value_n − balance_n
 *   totalReturn_n = equity_n − capital invested + Σ cashflow
 *   equityNet_n   = value_n × (1 − sale costs %) − balance_n
 *
 * Rate reset (P3-03, optional): with `fixYears` and `rateAfterFix`, the
 * pay rate applies for the first fixYears×12 months; the balance then
 * re-prices at rateAfterFix (interest-only: balance × rate/12; repayment:
 * re-amortised over the remaining term). Ignored for a fixed balance.
 *
 * Mirrored in Flask (metusa-deal-analyzer projection.py). Both are checked
 * against __tests__/fixtures/projection_golden.json (no rate reset).
 *
 * investmentReturns() turns the year rows into an IRR / equity-multiple
 * cash-flow vector: [−capital, cf₁, …, cf_N + terminal], where terminal is
 * the net sale proceeds after sale costs and loan repayment (or gross
 * equity when not selling).
 */

export interface ProjectionInput {
  /** Value capital growth applies to: purchase price, or ARV for BRRRR. */
  value0: number
  /** Year-1 income, after voids / occupancy. */
  annualIncome: number
  /** Year-1 running costs that are a % of rent (grow with rent). */
  rentLinkedCosts: number
  /** Year-1 running costs that are not (grow with cost inflation). */
  otherCosts: number
  /** Loan at the start of year 1 (after any refinance). */
  loan: number
  /** Annual interest rate, %. */
  annualRate: number
  termYears: number
  mortgageType: "repayment" | "interest-only"
  /** Monthly payment actually charged. Computed from the loan if omitted. */
  monthlyPayment?: number
  /** Balance to carry unchanged instead of amortising (e.g. a bridge with no refinance). */
  fixedBalance?: number
  rentGrowthPct: number
  costGrowthPct: number
  capitalGrowthPct: number
  /** Cash the investor has in the deal. */
  capitalInvested: number
  /** Selling costs assumed for equityNet, %. Default 3. */
  saleCostPct?: number
  years?: number
  /** Years the pay rate is fixed for; the rate resets after (P3-03). */
  fixYears?: number
  /** Annual rate after the fix ends, %. */
  rateAfterFix?: number
}

export interface ProjectionYear {
  year: number
  propertyValue: number
  equity: number
  annualRent: number
  annualCashFlow: number
  cumulativeCashFlow: number
  totalReturn: number
  loanBalance: number
  annualMortgage: number
  annualCosts: number
  equityNet: number
}

export const DEFAULT_COST_GROWTH_PCT = 2.5
export const DEFAULT_SALE_COST_PCT = 3

export function monthlyMortgagePayment(
  loan: number,
  annualRatePct: number,
  termYears: number,
  type: "repayment" | "interest-only",
): number {
  if (loan <= 0 || annualRatePct <= 0) return 0
  const i = annualRatePct / 100 / 12
  if (type === "interest-only") return Math.round(loan * i * 100) / 100
  const n = Math.max(termYears, 1) * 12
  const p = (loan * (i * Math.pow(1 + i, n))) / (Math.pow(1 + i, n) - 1)
  return Math.round(p * 100) / 100
}

/** Outstanding balance after `months` payments. Never below zero. */
export function outstandingBalance(
  loan: number,
  annualRatePct: number,
  monthlyPayment: number,
  months: number,
  type: "repayment" | "interest-only",
): number {
  if (loan <= 0) return 0
  if (type === "interest-only") return loan
  const i = annualRatePct / 100 / 12
  if (i <= 0) return Math.max(0, loan - monthlyPayment * months)
  const g = Math.pow(1 + i, months)
  return Math.max(0, loan * g - (monthlyPayment * (g - 1)) / i)
}

export function projectYears(input: ProjectionInput): ProjectionYear[] {
  const years = input.years ?? 5
  const gR = input.rentGrowthPct / 100
  const gC = input.costGrowthPct / 100
  const gV = input.capitalGrowthPct / 100
  const sale = (input.saleCostPct ?? DEFAULT_SALE_COST_PCT) / 100
  const payment =
    input.monthlyPayment ??
    monthlyMortgagePayment(input.loan, input.annualRate, input.termYears, input.mortgageType)
  const annualMortgage = Math.round(payment * 12 * 100) / 100

  // Rate reset at fix expiry (P3-03). Only for an amortising/IO loan that is
  // not carried as a fixed balance, and only if the fix ends in the horizon.
  const resetMonths =
    input.fixYears && input.fixYears > 0 && input.rateAfterFix != null && input.fixedBalance === undefined && input.loan > 0
      ? Math.round(input.fixYears * 12)
      : null
  let reset: { balance: number; payment: number; annualMortgage: number } | null = null
  if (resetMonths !== null && resetMonths < years * 12) {
    const balance = outstandingBalance(input.loan, input.annualRate, payment, resetMonths, input.mortgageType)
    const remainingYears = Math.max(input.termYears - resetMonths / 12, 1)
    const p2 = monthlyMortgagePayment(balance, input.rateAfterFix!, remainingYears, input.mortgageType)
    reset = { balance, payment: p2, annualMortgage: Math.round(p2 * 12 * 100) / 100 }
  }

  const out: ProjectionYear[] = []
  let cumulative = 0
  for (let n = 1; n <= years; n++) {
    const rentFactor = Math.pow(1 + gR, n - 1)
    const costFactor = Math.pow(1 + gC, n - 1)
    const rent = input.annualIncome * rentFactor
    const costs = input.rentLinkedCosts * rentFactor + input.otherCosts * costFactor
    const afterReset = reset !== null && 12 * n > resetMonths!
    const yearMortgage = afterReset ? reset!.annualMortgage : annualMortgage
    const cashflow = Math.round(rent - costs - yearMortgage)
    cumulative += cashflow
    const value = Math.round(input.value0 * Math.pow(1 + gV, n))
    const balance = Math.round(
      input.fixedBalance ??
        (afterReset
          ? outstandingBalance(reset!.balance, input.rateAfterFix!, reset!.payment, 12 * n - resetMonths!, input.mortgageType)
          : outstandingBalance(input.loan, input.annualRate, payment, 12 * n, input.mortgageType)),
    )
    const equity = value - balance
    out.push({
      year: n,
      propertyValue: value,
      equity,
      annualRent: Math.round(rent),
      annualCashFlow: cashflow,
      cumulativeCashFlow: cumulative,
      totalReturn: Math.round(equity - input.capitalInvested + cumulative),
      loanBalance: balance,
      annualMortgage: Math.round(yearMortgage),
      annualCosts: Math.round(costs),
      equityNet: Math.round(value * (1 - sale) - balance),
    })
  }
  return out
}

// ── Returns: IRR and equity multiple (P3-03) ──────────────────────────

export const DEFAULT_EXIT_AGENT_PCT = 1.5
export const DEFAULT_EXIT_LEGAL_GBP = 1500

export interface ReturnsInput {
  capitalInvested: number
  /** Sell at the end of the horizon (pay sale costs, repay the loan). Default true. */
  sellAtEnd?: boolean
  /** Agent fee on sale, % of value. Default 1.5. */
  saleCostsPct?: number
  /** Legal and other fixed sale costs, £. Default 1,500. */
  saleFixedCosts?: number
}

export interface ProjectionReturns {
  /** [−capital, cf₁, …, cf_N + terminal] */
  cashflows: number[]
  /** Net equity released at the end: value − sale costs − loan (or value − loan when holding). */
  terminalValue: number
  saleCosts: number
  /** Annual IRR, % (2 dp), or null when it isn't defined (no sign change). */
  irr: number | null
  /** (Σ annual cash flow + terminal) ÷ capital invested, or null with no capital in. */
  equityMultiple: number | null
  sellAtEnd: boolean
}

/** NPV at a periodic rate. */
export function npv(rate: number, cashflows: number[]): number {
  return cashflows.reduce((s, cf, t) => s + cf / Math.pow(1 + rate, t), 0)
}

/**
 * IRR by bisection on (−99.99%, 1000%]: the rate where NPV = 0. Returns a
 * fraction, or null when NPV doesn't change sign on that interval.
 */
export function irr(cashflows: number[]): number | null {
  if (cashflows.length < 2) return null
  let lo = -0.9999
  let hi = 10
  let fLo = npv(lo, cashflows)
  const fHi = npv(hi, cashflows)
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    const fMid = npv(mid, cashflows)
    if (Math.abs(fMid) < 1e-9 || hi - lo < 1e-12) return mid
    if (fLo * fMid < 0) hi = mid
    else {
      lo = mid
      fLo = fMid
    }
  }
  return (lo + hi) / 2
}

export function investmentReturns(years: ProjectionYear[], input: ReturnsInput): ProjectionReturns | null {
  if (!years.length) return null
  const sellAtEnd = input.sellAtEnd ?? true
  const last = years[years.length - 1]
  const saleCosts = sellAtEnd
    ? Math.round(last.propertyValue * ((input.saleCostsPct ?? DEFAULT_EXIT_AGENT_PCT) / 100) + (input.saleFixedCosts ?? DEFAULT_EXIT_LEGAL_GBP))
    : 0
  const terminalValue = last.propertyValue - saleCosts - last.loanBalance
  const cashflows = [-input.capitalInvested, ...years.map((y) => y.annualCashFlow)]
  cashflows[cashflows.length - 1] += terminalValue
  const r = input.capitalInvested > 0 ? irr(cashflows) : null
  const inflows = years.reduce((s, y) => s + y.annualCashFlow, 0) + terminalValue
  return {
    cashflows,
    terminalValue,
    saleCosts,
    irr: r === null ? null : Math.round(r * 10000) / 100,
    equityMultiple: input.capitalInvested > 0 ? Math.round((inflows / input.capitalInvested) * 100) / 100 : null,
    sellAtEnd,
  }
}
