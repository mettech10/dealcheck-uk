/**
 * Buy-to-let ICR stress test — FE mirror of metusa-deal-analyzer
 * `lending/icr.py` (P2-03). Thresholds come from `icr-params.json`, a
 * byte-identical copy of the BE `lending/params.json` (SHA-256 pinned in
 * tests), sourced from PRA SS13/16. Rates are fractions (0.055 = 5.5%).
 */
import params from "./icr-params.json"

export type IcrBorrower = "basic_rate" | "higher_additional" | "limited_company"
export const ICR_BORROWERS: readonly IcrBorrower[] = ["basic_rate", "higher_additional", "limited_company"]
export const ICR_RULES_VERSION: string = params.rules_version
export const ICR_SOURCE_URL: string = params.source.url

export class IcrError extends Error {}

export interface IcrInput {
  rentPcm: number
  value: number
  payRate: number
  loan?: number
  maxLtv?: number
  /** 2, 3, 5 … years; null = variable. Default 2. */
  fixYears?: number | null
  borrower?: IcrBorrower
  icrOverride?: number
}

export interface IcrResult {
  stressRate: number
  stressBasis: "pay_rate_5yr_fix" | "max_floor_or_pay_plus_uplift"
  requiredIcr: number
  icrActual: number | null
  icrActualPct: number | null
  passes: boolean
  loan: number
  maxLoanLtv: number
  maxLoanIcr: number | null
  maxLoan: number
  limitedBy: "ltv" | "icr"
  maxLtvIcr: number | null
  rentNeededPcm: number
  borrower: IcrBorrower
  fixYears: number | null
  assumptions: string[]
  rulesVersion: string
}

const profile = params.profiles[params.default_profile as keyof typeof params.profiles]
const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100

export function stressRate(payRate: number, fixYears: number | null | undefined): number {
  if (fixYears != null && fixYears >= profile.five_year_fix_min_years && profile.five_year_fix_stress === "pay_rate") {
    return payRate
  }
  // Round to basis-point precision to avoid 0.045 + 0.02 = 0.06499999…
  return Math.max(profile.stress_floor_rate, Math.round((payRate + profile.stress_uplift_pp) * 1e6) / 1e6)
}

export function calculateIcr(input: IcrInput): IcrResult {
  const { rentPcm: rent, value, payRate } = input
  if (!Number.isFinite(rent) || rent <= 0) throw new IcrError("rent must be greater than 0")
  if (!Number.isFinite(value) || value <= 0) throw new IcrError("value must be greater than 0")
  if (!Number.isFinite(payRate) || payRate < 0) throw new IcrError("pay rate must be 0 or more")
  const borrower = input.borrower ?? "basic_rate"
  if (!ICR_BORROWERS.includes(borrower)) throw new IcrError(`borrower must be one of ${ICR_BORROWERS.join(", ")}`)
  const fixYears = input.fixYears === undefined ? 2 : input.fixYears
  if (fixYears != null && !(fixYears > 0)) throw new IcrError("fix years must be positive, or null for variable")
  const ltv = input.maxLtv ?? profile.default_max_ltv
  if (!(ltv > 0 && ltv <= 1)) throw new IcrError("max LTV must be between 0 and 1")
  const required = input.icrOverride ?? profile.required_icr[borrower]
  if (!(required > 0)) throw new IcrError("ICR override must be greater than 0")

  const stress = stressRate(payRate, fixYears)
  const annualRent = rent * 12
  const maxLoanLtv = value * ltv
  const maxLoanIcr = stress > 0 ? annualRent / (required * stress) : null
  const icrBinds = maxLoanIcr != null && maxLoanIcr < maxLoanLtv
  const maxLoan = icrBinds ? (maxLoanIcr as number) : maxLoanLtv
  const loan = input.loan ?? maxLoanLtv
  if (loan < 0) throw new IcrError("loan must be 0 or more")
  const icrActual = loan > 0 && stress > 0 ? annualRent / (loan * stress) : null
  const fixed5 = fixYears != null && fixYears >= profile.five_year_fix_min_years

  const assumptions = [
    profile.notes.basis,
    profile.notes.stress,
    profile.notes.required_icr,
    "Rent is the gross rent you entered (not void-adjusted), as lenders value it.",
    "Portfolio landlords (4+ mortgaged BTL properties) face extra lender tests that are not modelled.",
  ]
  if (input.icrOverride != null) assumptions.push(`Required ICR overridden to ${Math.round(required * 100)}%.`)

  return {
    stressRate: stress,
    stressBasis: fixed5 && profile.five_year_fix_stress === "pay_rate" ? "pay_rate_5yr_fix" : "max_floor_or_pay_plus_uplift",
    requiredIcr: required,
    icrActual: icrActual == null ? null : r2(icrActual * 100) / 100,
    icrActualPct: icrActual == null ? null : r2(icrActual * 100),
    passes: icrActual == null || icrActual >= required - 1e-12,
    loan: r2(loan),
    maxLoanLtv: r2(maxLoanLtv),
    maxLoanIcr: maxLoanIcr == null ? null : r2(maxLoanIcr),
    maxLoan: r2(maxLoan),
    limitedBy: icrBinds ? "icr" : "ltv",
    maxLtvIcr: maxLoanIcr == null ? null : Math.round((maxLoanIcr / value) * 10000) / 10000,
    rentNeededPcm: r2((loan * stress * required) / 12),
    borrower,
    fixYears,
    assumptions,
    rulesVersion: params.rules_version,
  }
}
