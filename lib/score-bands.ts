/**
 * The one score scale. Every surface that turns a 0–100 deal score into a
 * label, colour, verdict or tone imports from here — nothing in
 * `components/` may carry its own score thresholds (enforced by
 * __tests__/scoreBands.test.ts).
 *
 * Bands (canonical since lib/dealScoring.ts introduced bandFromTotal):
 *   85+ Exceptional · 70+ Good Deal · 55+ Fair Deal · 40+ Marginal ·
 *   25+ Weak Deal · below 25 Poor Deal
 * Verdict: PROCEED ≥ 70 · REVIEW 40–69 · AVOID < 40
 *
 * The Flask mirror is scoring/bands.py in metusa-deal-analyzer — keep the
 * numbers identical.
 *
 * Pure module: no React, no browser APIs.
 */

export type ScoreColour = "teal" | "green" | "amber" | "orange" | "red"
export type Verdict = "PROCEED" | "REVIEW" | "AVOID"
export type ScoreTone = "good" | "ok" | "bad"

export interface ScoreBand {
  /** Inclusive lower bound of the band. */
  min: number
  label: string
  colour: ScoreColour
}

/** Highest band first. */
export const SCORE_BANDS: readonly ScoreBand[] = [
  { min: 85, label: "Exceptional", colour: "teal" },
  { min: 70, label: "Good Deal", colour: "green" },
  { min: 55, label: "Fair Deal", colour: "amber" },
  { min: 40, label: "Marginal", colour: "orange" },
  { min: 25, label: "Weak Deal", colour: "red" },
  { min: -Infinity, label: "Poor Deal", colour: "red" },
] as const

export const VERDICT_THRESHOLDS = { PROCEED: 70, REVIEW: 40 } as const

function normalise(total: number): number {
  return Number.isFinite(total) ? total : 0
}

export function scoreBand(total: number): ScoreBand {
  const t = normalise(total)
  return SCORE_BANDS.find((b) => t >= b.min) ?? SCORE_BANDS[SCORE_BANDS.length - 1]
}

export function bandFromTotal(total: number): { label: string; colour: ScoreColour } {
  const { label, colour } = scoreBand(total)
  return { label, colour }
}

export function verdictFromScore(total: number): Verdict {
  const t = normalise(total)
  if (t >= VERDICT_THRESHOLDS.PROCEED) return "PROCEED"
  if (t >= VERDICT_THRESHOLDS.REVIEW) return "REVIEW"
  return "AVOID"
}

/** Three-way tone for tiles and icons, derived from the verdict. */
export function scoreTone(total: number): ScoreTone {
  const v = verdictFromScore(total)
  return v === "PROCEED" ? "good" : v === "REVIEW" ? "ok" : "bad"
}

/** Severity order, worst → best. Used by the monotonicity test. */
export const COLOUR_ORDER: readonly ScoreColour[] = ["red", "orange", "amber", "green", "teal"]

/** Hex values for inline styles (SVG dials, share-card PNG, PDF). */
export const SCORE_COLOUR_HEX: Record<ScoreColour, string> = {
  teal: "#06b6d4",
  green: "#10b981",
  amber: "#f59e0b",
  orange: "#f97316",
  red: "#ef4444",
}

/** Text colour classes. */
export const SCORE_TEXT_CLASS: Record<ScoreColour, string> = {
  teal: "text-cyan-600 dark:text-cyan-400",
  green: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  orange: "text-orange-600 dark:text-orange-400",
  red: "text-red-600 dark:text-red-400",
}

/** Pill / badge classes (background, text, border). */
export const SCORE_BADGE_CLASS: Record<ScoreColour, string> = {
  teal: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
  green: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  amber: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
  orange: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30",
  red: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30",
}

/** Border-only classes for cards. */
export const SCORE_BORDER_CLASS: Record<ScoreColour, string> = {
  teal: "border-cyan-500/40",
  green: "border-emerald-500/40",
  amber: "border-amber-500/40",
  orange: "border-orange-500/40",
  red: "border-red-500/40",
}

/** Solid fill classes for bars. */
export const SCORE_BAR_CLASS: Record<ScoreColour, string> = {
  teal: "bg-cyan-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  orange: "bg-orange-500",
  red: "bg-red-500",
}

export function scoreColourHex(total: number): string {
  return SCORE_COLOUR_HEX[scoreBand(total).colour]
}

export function scoreColourClass(total: number): string {
  return SCORE_TEXT_CLASS[scoreBand(total).colour]
}

export function scoreBadgeClass(total: number): string {
  return SCORE_BADGE_CLASS[scoreBand(total).colour]
}

export function scoreBorderClass(total: number): string {
  return SCORE_BORDER_CLASS[scoreBand(total).colour]
}
