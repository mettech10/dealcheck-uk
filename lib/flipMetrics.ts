/**
 * Flip headline metrics (P3-14). Pure, no imports — calculations.ts uses
 * these inside the flip branch.
 */

/**
 * Annualised return from a holding-period return:
 *   ((1 + ROI) ^ (12 / months)) − 1
 * `roiPct` and the result are percentages. Null when there is no period.
 * A total loss (ROI ≤ −100%) annualises to −100%.
 */
export function annualisedReturn(roiPct: number, months: number): number | null {
  if (!Number.isFinite(roiPct) || !Number.isFinite(months) || months <= 0) return null
  const growth = 1 + roiPct / 100
  if (growth <= 0) return -100
  return (Math.pow(growth, 12 / months) - 1) * 100
}

/**
 * Lowest whole-pound sale price at which pre-tax profit is exactly £0,
 * using the engine's own arithmetic:
 *   profit(P) = round(P − round(P × agentPct/100) − fixedCosts)
 * where fixedCosts is every cost that doesn't scale with the sale price
 * (acquisition incl. SDLT, refurb + contingency, holding, finance, sale
 * legal and marketing). profit(P) rises by 0 or 1 per £1 of price, so
 * the first price where it reaches 0 gives exactly 0.
 */
export function flipBreakEvenPrice(fixedCosts: number, agentPct: number): number {
  const p = Math.max(agentPct, 0) / 100
  if (p >= 1) return Number.POSITIVE_INFINITY
  const profit = (price: number) => Math.round(price - Math.round(price * p) - fixedCosts)
  let price = Math.max(0, Math.floor(fixedCosts / (1 - p)) - 3)
  while (profit(price) < 0) price++
  while (price > 0 && profit(price - 1) >= 0) price--
  return price
}

/** (ARV − break-even) / ARV, as a percentage. Negative when the deal loses money. */
export function marginOfSafetyPct(arv: number, breakEven: number): number {
  if (!(arv > 0) || !Number.isFinite(breakEven)) return 0
  return ((arv - breakEven) / arv) * 100
}
