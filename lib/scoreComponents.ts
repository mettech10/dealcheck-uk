/**
 * Score transparency (P3-13): turn a ScoreResult into rows that add up.
 *
 * Each category is a component with its points, maximum and a one-line
 * reason (its weakest factor). Caps, penalties and the comparables
 * modifier follow as signed adjustment rows, so
 *   sum(component points) + sum(adjustment points) === total
 * always holds. Scores from an older source with no itemised
 * adjustments get one honest "not itemised" row for any difference.
 *
 * Confidence is passed in (P3-01's data-confidence meter); it describes
 * how much of the input is backed by data and never changes the score.
 */
import type { ScoreAdjustment, ScoreCategory, ScoreResult } from "./dealScoring"

export interface ScoreComponentRow {
  name: string
  points: number
  max: number
  reason: string
  factors: ScoreCategory["factors"]
}

/** Same shape as P3-01's `dataConfidence()` result. */
export interface ScoreConfidence {
  pct: number
  backed: number
  total: number
  level: "low" | "medium" | "high"
}

export interface ScoreBreakdown {
  components: ScoreComponentRow[]
  adjustments: ScoreAdjustment[]
  /** Sum of component points before adjustments. */
  subtotal: number
  total: number
  max: number
}

export function componentReason(category: ScoreCategory): string {
  const factors = category.factors ?? []
  if (!factors.length) return category.score >= category.maxScore ? "Full marks" : "No factor detail"
  const shortfall = (f: ScoreCategory["factors"][number]) => f.maxScore - f.score
  const weakest = [...factors].sort((a, b) => shortfall(b) - shortfall(a))[0]
  if (shortfall(weakest) <= 0) return "Full marks on every factor"
  const strongest = [...factors].sort((a, b) => b.score / (b.maxScore || 1) - a.score / (a.maxScore || 1))[0]
  const lost = `Lost most on ${weakest.name} (${weakest.value}: ${weakest.score}/${weakest.maxScore})`
  return strongest !== weakest && strongest.score > 0
    ? `${lost}; best on ${strongest.name} (${strongest.score}/${strongest.maxScore})`
    : lost
}

export function scoreBreakdown(result: ScoreResult): ScoreBreakdown {
  const components = (result.categories ?? []).map((c) => ({
    name: c.name,
    points: c.score,
    max: c.maxScore,
    reason: componentReason(c),
    factors: c.factors ?? [],
  }))
  const subtotal = components.reduce((s, c) => s + c.points, 0)
  const max = components.reduce((s, c) => s + c.max, 0)
  const adjustments = [...(result.adjustments ?? [])]
  const diff = result.total - subtotal - adjustments.reduce((s, a) => s + a.points, 0)
  if (diff !== 0) {
    adjustments.push({ kind: diff < 0 ? "cap" : "comps", label: "Adjustment not itemised by this score's source", points: diff })
  }
  return { components, adjustments, subtotal, total: result.total, max }
}

export const confidenceLabel = (c: ScoreConfidence): string =>
  `${c.level[0].toUpperCase()}${c.level.slice(1)} data confidence: ${c.backed} of ${c.total} key inputs backed by data (${c.pct}%)`
