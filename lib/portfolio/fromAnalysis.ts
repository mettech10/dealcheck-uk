/**
 * Saved analysis → portfolio entry (P3-10). Pure.
 *
 * One mapping for every "Add to portfolio" entry point (results page,
 * saved-deals list) so price, loan and rent are always the analyser's own
 * figures: purchase price, results.mortgageAmount and the monthly rent.
 */

import type { CalculationResults, PropertyFormData } from "@/lib/types"

export interface PortfolioDraft {
  address: string
  postcode?: string
  purchase_price: number
  current_value: number
  outstanding_mortgage: number
  mortgage_rate?: number
  mortgage_type: "repayment" | "interest_only"
  monthly_rent: number
  monthly_mortgage: number
  monthly_expenses: number
  strategy: string
  bedrooms?: number
  property_type?: string
  analysis_id?: string
}

const STRATEGY_LABEL: Record<string, string> = {
  btl: "BTL",
  hmo: "HMO",
  brr: "BRRRR",
  flip: "Flip",
  r2sa: "SA",
  development: "Development",
}

const PROPERTY_TYPE_LABEL: Record<string, string> = {
  terraced: "Terraced",
  "semi-detached": "Semi-Detached",
  detached: "Detached",
  "end-of-terrace": "End of Terrace",
  "flat-apartment": "Flat",
  bungalow: "Bungalow",
  maisonette: "Maisonette",
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export function portfolioDraftFromAnalysis(
  data: PropertyFormData,
  results: Pick<CalculationResults, "mortgageAmount" | "monthlyMortgagePayment" | "monthlyRunningCosts">,
  analysisId?: string | null,
): PortfolioDraft {
  const price = num(data.purchasePrice)
  const isBrrrr = data.investmentType === "brr"
  const draft: PortfolioDraft = {
    address: data.address ?? "",
    purchase_price: price,
    // BRRRR is valued at the ARV it was refinanced against; others at cost.
    current_value: isBrrrr && num(data.arv) > 0 ? num(data.arv) : price,
    outstanding_mortgage: Math.round(num(results.mortgageAmount)),
    mortgage_type: data.mortgageType === "repayment" ? "repayment" : "interest_only",
    monthly_rent: num(data.monthlyRent),
    monthly_mortgage: Math.round(num(results.monthlyMortgagePayment)),
    monthly_expenses: Math.round(num(results.monthlyRunningCosts)),
    strategy: STRATEGY_LABEL[data.investmentType ?? "btl"] ?? String(data.investmentType ?? "BTL").toUpperCase(),
  }
  if (data.postcode) draft.postcode = data.postcode
  if (data.purchaseType === "mortgage" && num(data.interestRate) > 0) draft.mortgage_rate = num(data.interestRate)
  if (num(data.bedrooms) > 0) draft.bedrooms = num(data.bedrooms)
  const pt = data.propertyTypeDetail ? PROPERTY_TYPE_LABEL[data.propertyTypeDetail] : undefined
  if (pt) draft.property_type = pt
  if (analysisId && UUID.test(analysisId)) draft.analysis_id = analysisId
  return draft
}

/** The ?prefill= link the results page uses. */
export function portfolioPrefillHref(draft: PortfolioDraft): string {
  return `/tools/portfolio?prefill=${encodeURIComponent(JSON.stringify(draft))}`
}

export { UUID as PORTFOLIO_UUID_RE }
