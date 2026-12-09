/**
 * Pre-let compliance presets (P3-15), England private rented sector.
 *
 * Requirements and sources live in lib/params/compliance-england-2026.json
 * (checked on gov.uk). The costs there are placeholder assumptions —
 * there is no official price — so every preset is editable and shown as
 * an assumption until the user changes it.
 */
import params from "./params/compliance-england-2026.json"
import type { PropertyFormData } from "./types"

export interface CompliancePreset {
  id: string
  label: string
  requirement: string
  frequency: string
  source_url: string
  assumed_cost: number
}

export const COMPLIANCE_RULES_VERSION: string = params.rules_version
export const COMPLIANCE_VERIFIED_ON: string = params.verified_on
export const COMPLIANCE_PRESETS: CompliancePreset[] = params.items

export function compliancePreset(id: string): CompliancePreset | undefined {
  return COMPLIANCE_PRESETS.find((p) => p.id === id)
}

/** Strategies whose purchase includes letting the property (and so pre-let compliance). */
export function complianceApplies(data: Pick<PropertyFormData, "investmentType" | "saOwnershipType" | "nation">): boolean {
  if (data.nation && data.nation !== "england") return false
  if (data.investmentType === "btl" || data.investmentType === "hmo" || data.investmentType === "brr") return true
  return data.investmentType === "r2sa" && data.saOwnershipType === "own"
}

/** Sum of the compliance items the user ticked (0 when none or not applicable). */
export function complianceTotal(data: Pick<PropertyFormData, "complianceItems">): number {
  return (data.complianceItems ?? []).reduce((s, i) => s + Math.max(0, Number(i.cost) || 0), 0)
}

/** Is this item still at its placeholder cost (i.e. an assumption)? */
export function isAssumedCost(item: { id: string; cost: number }): boolean {
  return compliancePreset(item.id)?.assumed_cost === Number(item.cost)
}
