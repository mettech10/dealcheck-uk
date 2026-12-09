/**
 * Serviced-accommodation guest turnovers per month. Pure module.
 *
 * One rule for every entry point (form, strategy switcher, API, Screener,
 * saved-deal re-runs):
 *   - an explicit saAvgStaysPerMonth wins;
 *   - otherwise stays = occupied nights ÷ average stay length, where
 *     occupied nights = 30 × occupancy % and stay length defaults to 3.
 * Rounded to 0.1, the same as the analyse form.
 */
import type { PropertyFormData } from "./types"

export const DEFAULT_SA_STAY_LENGTH_NIGHTS = 3
export const DEFAULT_SA_CLEANING_PER_STAY = 80

type SaStayInputs = Pick<
  PropertyFormData,
  "saAvgStaysPerMonth" | "saOccupancyRate" | "saAvgStayLengthNights"
>

function num(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

export function saStaysPerMonth(data: SaStayInputs): number {
  const explicit = num(data.saAvgStaysPerMonth)
  if (explicit !== undefined) return Math.max(0, explicit)
  const occupancy = Math.min(Math.max(num(data.saOccupancyRate) ?? 0, 0), 100)
  const stayLengthInput = num(data.saAvgStayLengthNights)
  const stayLength = stayLengthInput && stayLengthInput > 0 ? stayLengthInput : DEFAULT_SA_STAY_LENGTH_NIGHTS
  const occupiedNights = 30 * (occupancy / 100)
  return Math.round((occupiedNights / stayLength) * 10) / 10
}

/** Monthly cleaning cost: cost per stay (default £80) × stays per month. */
export function saMonthlyCleaning(
  data: SaStayInputs & Pick<PropertyFormData, "saCleaningCostPerStay">,
): number {
  const perStay = num(data.saCleaningCostPerStay) ?? DEFAULT_SA_CLEANING_PER_STAY
  return Math.round(perStay * saStaysPerMonth(data) * 100) / 100
}
