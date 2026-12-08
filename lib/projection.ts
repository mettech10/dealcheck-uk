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
 * Mirrored in Flask (metusa-deal-analyzer projection.py). Both are checked
 * against __tests__/fixtures/projection_golden.json.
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

  const out: ProjectionYear[] = []
  let cumulative = 0
  for (let n = 1; n <= years; n++) {
    const rentFactor = Math.pow(1 + gR, n - 1)
    const costFactor = Math.pow(1 + gC, n - 1)
    const rent = input.annualIncome * rentFactor
    const costs = input.rentLinkedCosts * rentFactor + input.otherCosts * costFactor
    const cashflow = Math.round(rent - costs - annualMortgage)
    cumulative += cashflow
    const value = Math.round(input.value0 * Math.pow(1 + gV, n))
    const balance = Math.round(
      input.fixedBalance ??
        outstandingBalance(input.loan, input.annualRate, payment, 12 * n, input.mortgageType),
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
      annualMortgage: Math.round(annualMortgage),
      annualCosts: Math.round(costs),
      equityNet: Math.round(value * (1 - sale) - balance),
    })
  }
  return out
}
