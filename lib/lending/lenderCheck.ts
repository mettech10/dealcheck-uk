/**
 * Deal-level lender check (P2-04): which loan, rent and rate the ICR test
 * applies to for each strategy, or null where there is no BTL mortgage.
 *
 *  BTL / HMO  — purchase mortgage on the purchase price at the pay rate.
 *  BRRRR      — the refinance mortgage on the ARV at the refinance rate.
 *  Hidden     — cash or bridging purchases, flips, development, SA/R2SA
 *               (lenders assess holiday-let/SA income differently).
 */
import { calculateIcr, type IcrBorrower, type IcrResult } from "./icr"
import type { CalculationResults, PropertyFormData } from "../types"

export interface LenderCheck extends IcrResult {
  basis: "purchase" | "refinance"
  verdict: string
}

export function defaultIcrBorrower(data: Pick<PropertyFormData, "lenderBorrowerType" | "flipOwnershipStructure">): IcrBorrower {
  if (data.lenderBorrowerType) return data.lenderBorrowerType
  return "basic_rate"
}

export function lenderCheckFor(data: PropertyFormData, results: CalculationResults): LenderCheck | null {
  const rent = Number(data.monthlyRent) || 0
  if (!(rent > 0)) return null
  const fixFor = (f: PropertyFormData["mortgageFixYears"]) => (f === "variable" ? null : (f ?? 2))
  let fixYears = fixFor(data.mortgageFixYears)
  const borrower = defaultIcrBorrower(data)

  let input: { loan: number; value: number; payRate: number; maxLtv: number; basis: LenderCheck["basis"] } | null = null
  if ((data.investmentType === "btl" || data.investmentType === "hmo") && data.purchaseType === "mortgage") {
    const loan = Number(results.mortgageAmount) || 0
    if (loan > 0) input = { loan, value: data.purchasePrice, payRate: data.interestRate / 100, maxLtv: 0.75, basis: "purchase" }
  } else if (data.investmentType === "brr" && (data.brrrExitStrategy ?? "btl") !== "sa") {
    const loan = Number(results.refinancedMortgageAmount) || 0
    const arv = Number(data.arv) || 0
    if (loan > 0 && arv > 0) {
      input = {
        loan,
        value: arv,
        payRate: (data.refinanceRate ?? data.interestRate) / 100,
        maxLtv: (data.refinanceLTV ?? 75) / 100,
        basis: "refinance",
      }
      fixYears = fixFor(data.refinanceFixYears)
    }
  }
  if (!input || !(input.value > 0) || !(input.payRate >= 0)) return null

  const r = calculateIcr({ rentPcm: rent, value: input.value, payRate: input.payRate, loan: input.loan, maxLtv: input.maxLtv, fixYears, borrower })
  const req = `${Math.round(r.requiredIcr * 100)}%`
  const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`
  const verdict = r.passes
    ? `Passes at ${req}`
    : `Needs rent of ${gbp(r.rentNeededPcm)}/mo or a loan of ${gbp(r.maxLoanIcr ?? 0)}`
  return { ...r, basis: input.basis, verdict }
}
