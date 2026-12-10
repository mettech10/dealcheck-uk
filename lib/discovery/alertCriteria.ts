/**
 * Alert thresholds for saved discovery searches (P3-09). Browser-safe: no
 * Node imports, so the saved-search list can describe an alert.
 */

import { VERDICT_THRESHOLDS } from "@/lib/score-bands"

/** Default when the user set no threshold: the PROCEED band (matches the old email). */
export const DEFAULT_ALERT_MIN_SCORE = VERDICT_THRESHOLDS.PROCEED

export interface AlertCriteria {
  /** Gross yield floor, % (e.g. 7). */
  minGrossYield?: number | null
  /** Deal score floor, 0–100. */
  minScore?: number | null
}

const toNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Effective thresholds: with none set, alert on PROCEED-band scores (70+). */
export function effectiveCriteria(c: AlertCriteria): { minGrossYield: number | null; minScore: number | null } {
  const minGrossYield = toNum(c.minGrossYield)
  const minScore = toNum(c.minScore)
  if (minGrossYield === null && minScore === null) return { minGrossYield: null, minScore: DEFAULT_ALERT_MIN_SCORE }
  return { minGrossYield, minScore }
}

export function describeCriteria(c: AlertCriteria): string {
  const { minGrossYield, minScore } = effectiveCriteria(c)
  const parts: string[] = []
  if (minScore !== null) parts.push(`score ${minScore}+`)
  if (minGrossYield !== null) parts.push(`gross yield ${minGrossYield}%+`)
  return parts.join(" and ")
}
