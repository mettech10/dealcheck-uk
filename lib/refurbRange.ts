/**
 * Refurb range, contingency tiers and EPC upgrade line (P3-07). Pure.
 *
 * Range: low / base / high = base × 0.85 / 1 / 1.25 (configurable).
 * Contingency default by scope of works (course guidance, configurable via
 * refurbContingencyPercent): cosmetic 10%, medium 15%, heavy 20%.
 *   condition → scope: excellent / good / cosmetic → cosmetic,
 *                      full-refurb → medium, structural → heavy.
 *
 * EPC (verified on gov.uk, 9 Dec 2026):
 * - Now: rented homes in England and Wales need EPC E or above, and
 *   landlords are not required to spend more than £3,500 (incl. VAT) to
 *   get there ("Domestic private rented property: minimum energy efficiency
 *   standard – landlord guidance", updated 5 May 2026).
 * - Planned: a move to EPC C from 1 October 2030 ("Energy reforms to cut
 *   bills…", 4 Nov 2026). No cost cap for C is confirmed, so no default
 *   amount is assumed for D/E: the line asks for a quote.
 * An F/G property defaults to the £3,500 cap (the most a landlord must
 * currently spend to reach E). Any user-entered epcUpgradeCost wins.
 */
import type { PropertyFormData } from "./types"

export type RefurbScope = "cosmetic" | "medium" | "heavy"

export const CONTINGENCY_PCT_BY_SCOPE: Record<RefurbScope, number> = { cosmetic: 10, medium: 15, heavy: 20 }
export const REFURB_RANGE_FACTORS = { low: 0.85, high: 1.25 } as const
export const EPC_E_COST_CAP_GBP = 3500
export const EPC_C_TARGET_DATE = "2030-10-01"
export const EPC_SOURCES = {
  current: "https://www.gov.uk/guidance/domestic-private-rented-property-minimum-energy-efficiency-standard-landlord-guidance",
  planned: "https://www.gov.uk/government/news/energy-reforms-to-cut-bills-and-put-power-back-in-peoples-hands",
} as const

export function refurbScopeFor(condition: string | undefined): RefurbScope {
  if (condition === "structural") return "heavy"
  if (condition === "full-refurb") return "medium"
  return "cosmetic"
}

/** Contingency %: the user's figure if set, else the tier for the property's condition. */
export function contingencyPctFor(data: Pick<PropertyFormData, "condition" | "refurbContingencyPercent">): number {
  const user = data.refurbContingencyPercent
  if (user !== undefined && user !== null && Number.isFinite(Number(user))) return Math.min(Math.max(Number(user), 0), 50)
  return CONTINGENCY_PCT_BY_SCOPE[refurbScopeFor(data.condition)]
}

const BAND_ORDER = ["A", "B", "C", "D", "E", "F", "G"] as const

export interface EpcUpgrade {
  band: string
  /** Needs work to reach C by 2030 (band D–G). */
  belowC: boolean
  /** Below the current legal minimum E (band F/G). */
  belowE: boolean
  /** Amount included in the deal, £ (user's figure, or £3,500 for F/G). */
  cost: number
  basis: "user" | "e_cost_cap" | "none"
}

export function epcUpgradeFor(data: Pick<PropertyFormData, "epcBand" | "epcUpgradeCost">): EpcUpgrade | null {
  const band = String(data.epcBand ?? "").trim().toUpperCase().charAt(0)
  const idx = BAND_ORDER.indexOf(band as (typeof BAND_ORDER)[number])
  if (idx < 0) return null
  const belowC = idx > 2
  if (!belowC) return null
  const belowE = idx > 4
  const user = data.epcUpgradeCost
  if (user !== undefined && user !== null && Number.isFinite(Number(user))) {
    return { band, belowC, belowE, cost: Math.max(0, Number(user)), basis: "user" }
  }
  return belowE
    ? { band, belowC, belowE, cost: EPC_E_COST_CAP_GBP, basis: "e_cost_cap" }
    : { band, belowC, belowE, cost: 0, basis: "none" }
}

export interface RefurbEstimate {
  scope: RefurbScope
  low: number
  base: number
  high: number
  contingencyPct: number
  contingency: number
  epcUpgrade: EpcUpgrade | null
}

export function refurbEstimate(
  data: Pick<PropertyFormData, "condition" | "refurbishmentBudget" | "refurbContingencyPercent" | "epcBand" | "epcUpgradeCost">,
  factors: { low: number; high: number } = REFURB_RANGE_FACTORS,
): RefurbEstimate {
  const base = Math.max(0, Number(data.refurbishmentBudget) || 0)
  const pct = contingencyPctFor(data)
  return {
    scope: refurbScopeFor(data.condition),
    low: Math.round(base * factors.low),
    base: Math.round(base),
    high: Math.round(base * factors.high),
    contingencyPct: pct,
    contingency: Math.round((base * pct) / 100),
    epcUpgrade: epcUpgradeFor(data),
  }
}
