/**
 * Flip sensitivities (P3-14): ARV ±5/10%, refurb +10/20%, +2/+4 months.
 * Each row is a full calculateAll re-run with one input changed, so
 * agent fees, contingency, finance, holding costs and tax all follow.
 */
import { calculateAll } from "./calculations"
import type { CalculationResults, PropertyFormData } from "./types"

export interface FlipSensitivityRow {
  key: string
  label: string
  /** The changed input, for display ("ARV £270,000"). */
  input: string
  preTaxProfit: number
  postTaxProfit: number
  postTaxRoiPct: number
  annualisedRoiPct: number | null
  /** Pre-tax profit change vs base. */
  deltaPreTax: number
}

export const FLIP_ARV_STEPS = [-10, -5, 5, 10] as const
export const FLIP_REFURB_STEPS = [10, 20] as const
export const FLIP_MONTH_STEPS = [2, 4] as const

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`

export function flipSensitivities(data: PropertyFormData, base?: CalculationResults): FlipSensitivityRow[] {
  const baseResults = base ?? calculateAll(data)
  const arv = data.arv || data.purchasePrice
  const refurb = data.refurbishmentBudget || 0
  const months = data.flipHoldingMonths ?? 6
  const basePre = baseResults.flipPreTaxProfit ?? 0

  const row = (key: string, label: string, input: string, r: CalculationResults): FlipSensitivityRow => ({
    key,
    label,
    input,
    preTaxProfit: r.flipPreTaxProfit ?? 0,
    postTaxProfit: r.flipPostTaxProfit ?? 0,
    postTaxRoiPct: r.flipPostTaxROI ?? 0,
    annualisedRoiPct: r.flipAnnualisedROI ?? null,
    deltaPreTax: (r.flipPreTaxProfit ?? 0) - basePre,
  })

  const rows: FlipSensitivityRow[] = [row("base", "Base case", `ARV ${gbp(arv)}`, baseResults)]
  for (const pct of FLIP_ARV_STEPS) {
    const v = Math.round(arv * (1 + pct / 100))
    rows.push(row(`arv${pct}`, `ARV ${pct > 0 ? "+" : ""}${pct}%`, `ARV ${gbp(v)}`, calculateAll({ ...data, arv: v })))
  }
  for (const pct of FLIP_REFURB_STEPS) {
    const v = Math.round(refurb * (1 + pct / 100))
    rows.push(row(`refurb+${pct}`, `Refurb +${pct}%`, `Refurb ${gbp(v)}`, calculateAll({ ...data, refurbishmentBudget: v })))
  }
  for (const m of FLIP_MONTH_STEPS) {
    rows.push(
      row(`months+${m}`, `+${m} months`, `${months + m} months`, calculateAll({ ...data, flipHoldingMonths: months + m })),
    )
  }
  return rows
}
