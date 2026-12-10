// P3-17: BRRRR seasoning — the months between buying and refinancing.
// Pure helpers behind the timeline and warnings on the BRRRR results page.
// The numbers come from calculateAll(); this file only arranges them.

import type { CalculationResults, PropertyFormData } from "./types"

/** Below this many months of ownership, many BTL lenders won't remortgage
 *  on the new value. The exact rule varies by lender, so this is a prompt to
 *  check, not a hard limit. */
export const TYPICAL_SEASONING_MONTHS = 6

export interface SeasoningMilestone {
  key: "buy" | "refurb" | "let" | "bridge-end" | "refinance"
  /** Months after completion. */
  month: number
  label: string
  detail: string
}

export interface SeasoningWarning {
  key: "bridge-term-short" | "under-typical-seasoning" | "retained-interest"
  tone: "warn" | "info"
  text: string
}

const plural = (n: number) => `${n} month${n === 1 ? "" : "s"}`

/** Timeline from completion to refinance, ordered by month. Empty when the
 *  analysis has no months-to-refinance (older saved deals). */
export function seasoningTimeline(
  data: Pick<PropertyFormData, "purchaseType" | "bridgingTermMonths">,
  results: Pick<CalculationResults, "brrrrMonthsToRefinance" | "brrrrHoldingMonths">,
): SeasoningMilestone[] {
  const refi = results.brrrrMonthsToRefinance
  if (refi === undefined) return []
  const works = Math.min(results.brrrrHoldingMonths ?? 0, refi)
  const steps: SeasoningMilestone[] = [
    { key: "buy", month: 0, label: "Buy", detail: "Completion — bridge or cash funds the purchase" },
  ]
  if (works > 0) {
    steps.push({ key: "refurb", month: 0, label: "Refurb", detail: `Empty for ${plural(works)} while works run` })
  }
  if (works < refi) {
    steps.push({ key: "let", month: works, label: "Let", detail: `Tenanted for ${plural(refi - works)} before the remortgage` })
  }
  if (data.purchaseType === "bridging-loan" && data.bridgingTermMonths && data.bridgingTermMonths < refi) {
    steps.push({
      key: "bridge-end",
      month: data.bridgingTermMonths,
      label: "Bridge term ends",
      detail: "The refinance hasn't happened yet — the bridge needs extending",
    })
  }
  steps.push({ key: "refinance", month: refi, label: "Refinance", detail: "BTL remortgage on the new value repays the bridge" })
  return steps
}

/** Warnings about the months-to-refinance assumption. */
export function seasoningWarnings(
  data: Pick<PropertyFormData, "purchaseType" | "bridgingInterestTreatment">,
  results: Pick<
    CalculationResults,
    "brrrrMonthsToRefinance" | "brrrrBridgeTermShortfallMonths" | "brrrrBridgingInterestMonths"
  >,
): SeasoningWarning[] {
  const refi = results.brrrrMonthsToRefinance
  if (refi === undefined) return []
  const out: SeasoningWarning[] = []
  const short = results.brrrrBridgeTermShortfallMonths ?? 0
  if (data.purchaseType === "bridging-loan" && short > 0) {
    out.push({
      key: "bridge-term-short",
      tone: "warn",
      text: `The bridge term is ${plural(short)} shorter than the time to refinance. Interest is charged for the extra months at the same rate, but extension fees and default rates aren't included — agree an extension with the lender or pick a longer term.`,
    })
  }
  if (refi < TYPICAL_SEASONING_MONTHS) {
    out.push({
      key: "under-typical-seasoning",
      tone: "warn",
      text: `Refinancing after ${plural(refi)}: many lenders want around ${TYPICAL_SEASONING_MONTHS} months' ownership before lending on the new value. Rules vary by lender — check before relying on this.`,
    })
  }
  if (data.purchaseType === "bridging-loan" && data.bridgingInterestTreatment === "retained") {
    out.push({
      key: "retained-interest",
      tone: "info",
      text: `Retained interest is deducted for the full term at completion (${plural(results.brrrrBridgingInterestMonths ?? 0)} here). Some lenders refund unused months on early repayment; no refund is assumed.`,
    })
  }
  return out
}
