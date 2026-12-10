/**
 * Strategy inputs: which fields each strategy needs, how a missing one is
 * suggested, and the defaults applied when the same property is re-run
 * under another strategy.
 *
 * Shared by the strategy switcher (components/analyse/strategy-switcher.tsx)
 * and the side-by-side comparison (lib/strategyComparison.ts), so a
 * comparison column is exactly what switching to that strategy and
 * accepting the suggestions would produce. Pure — no React.
 */
import type { BackendResults, InvestmentType, PropertyFormData } from "./types"

export interface StrategyContext {
  avgRent: number | null
  avgSold: number | null
}

/** Area rent and sold-price averages the suggestions lean on. */
export function strategyContext(backendData?: BackendResults | null): StrategyContext {
  const rents = (backendData?.rent_comparables ?? [])
    .map((r) => r.monthly_rent)
    .filter((n): n is number => !!n)
  const avgRent = rents.length
    ? Math.round(rents.reduce((a, b) => a + b, 0) / rents.length)
    : backendData?.postcode_benchmark?.median_monthly_rent ?? null
  const avgSold =
    backendData?.avg_sold_price ??
    (() => {
      const s = (backendData?.sold_comparables ?? []).map((x) => x.price).filter((n): n is number => !!n)
      return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null
    })()
  return { avgRent, avgSold }
}

export interface FieldDef {
  key: keyof PropertyFormData
  label: string
  prefix?: string
  suffix?: string
  /** Suggested starting value when the field isn't already known. */
  suggest: (d: PropertyFormData, ctx: StrategyContext) => number | undefined
  /**
   * Rule-of-thumb value offered behind a "Use estimate" button — never
   * pre-filled. Accepting it tags the ARV as `assumed` (P1-11).
   */
  estimate?: { value: (d: PropertyFormData) => number; note: string }
}

export type ArvSource = "existing" | "comparables" | "assumed" | "user" | null

export const STRATEGY_META: Record<
  InvestmentType,
  { label: string; icon: string; fullName: string }
> = {
  btl: { label: "BTL", icon: "🏠", fullName: "Buy-to-Let" },
  hmo: { label: "HMO", icon: "🏘", fullName: "HMO" },
  brr: { label: "BRR", icon: "🔄", fullName: "BRRRR" },
  flip: { label: "Flip", icon: "🔨", fullName: "Flip" },
  r2sa: { label: "SA", icon: "🌟", fullName: "Serviced Accommodation" },
  development: { label: "Dev", icon: "🏗", fullName: "Development" },
}

export const STRATEGY_ORDER: InvestmentType[] = ["btl", "hmo", "brr", "flip", "r2sa", "development"]

// Strategy-specific fields the modal collects. Base property details
// (price, deposit, mortgage, legals…) are always carried over silently.
export const STRATEGY_FIELDS: Record<InvestmentType, FieldDef[]> = {
  btl: [
    {
      key: "monthlyRent",
      label: "Monthly Rent",
      prefix: "£",
      suffix: "/mo",
      suggest: (d, c) =>
        d.monthlyRent ||
        (d.roomCount && d.avgRoomRate ? d.roomCount * d.avgRoomRate : undefined) ||
        c.avgRent ||
        Math.round(d.purchasePrice * 0.005),
    },
  ],
  hmo: [
    { key: "roomCount", label: "Number of Rooms", suggest: (d) => d.roomCount || (d.bedrooms >= 5 ? d.bedrooms : d.bedrooms + 1) },
    { key: "avgRoomRate", label: "Rent per Room", prefix: "£", suffix: "/mo", suggest: (d) => d.avgRoomRate || 550 },
    { key: "bills", label: "Bills (Monthly)", prefix: "£", suffix: "/mo", suggest: (d) => d.bills || 300 },
  ],
  brr: [
    {
      key: "arv", label: "After-Repair Value (ARV)", prefix: "£",
      suggest: (d, c) => d.arv || c.avgSold || undefined,
      estimate: { value: (d) => Math.round(d.purchasePrice * 1.3), note: "purchase price + 30%" },
    },
    { key: "refurbishmentBudget", label: "Refurb Budget", prefix: "£", suggest: (d) => d.refurbishmentBudget || Math.round(d.purchasePrice * 0.15) },
    { key: "refinanceLTV", label: "Refinance LTV", suffix: "%", suggest: (d) => d.refinanceLTV || 75 },
  ],
  flip: [
    {
      key: "arv", label: "After-Repair Value (ARV)", prefix: "£",
      suggest: (d, c) => d.arv || c.avgSold || undefined,
      estimate: { value: (d) => Math.round(d.purchasePrice * 1.25), note: "purchase price + 25%" },
    },
    { key: "refurbishmentBudget", label: "Refurb Budget", prefix: "£", suggest: (d) => d.refurbishmentBudget || Math.round(d.purchasePrice * 0.15) },
    { key: "flipAgentFeePercent", label: "Sale Agent Fee", suffix: "%", suggest: (d) => d.flipAgentFeePercent || 1.5 },
  ],
  r2sa: [
    { key: "saNightlyRate", label: "Nightly Rate", prefix: "£", suffix: "/night", suggest: (d) => d.saNightlyRate || 120 },
    { key: "saOccupancyRate", label: "Occupancy", suffix: "%", suggest: (d) => d.saOccupancyRate || 65 },
    { key: "saPlatformFeePercent", label: "Platform Fee", suffix: "%", suggest: (d) => d.saPlatformFeePercent || 15 },
    { key: "saCleaningCostPerStay", label: "Cleaning per Stay", prefix: "£", suggest: (d) => d.saCleaningCostPerStay || 80 },
    { key: "saUtilitiesMonthly", label: "Utilities (Monthly)", prefix: "£", suffix: "/mo", suggest: (d) => d.saUtilitiesMonthly || 200 },
  ],
  development: [], // routed to the full builder — too detailed for a mini-form
}

// Defaults applied on switch so the chosen strategy's engine never sees
// NaN/undefined for fields the mini-form doesn't ask about.
export function strategyDefaults(target: InvestmentType, d: PropertyFormData): Partial<PropertyFormData> {
  switch (target) {
    case "hmo":
      return { hmoLicenceCost: d.hmoLicenceCost ?? 1000, insurance: d.insurance || 800 }
    case "brr":
      return {
        bridgingLTV: d.bridgingLTV ?? 70,
        bridgingMonthlyRate: d.bridgingMonthlyRate ?? 0.75,
        bridgingTermMonths: d.bridgingTermMonths ?? 6,
        refinanceRate: d.refinanceRate ?? d.interestRate ?? 5.5,
        refinanceTermYears: d.refinanceTermYears ?? 25,
        refurbContingencyPercent: d.refurbContingencyPercent ?? 10,
        brrrExitStrategy: d.brrrExitStrategy ?? "btl",
      }
    case "flip":
      return {
        flipOwnershipStructure: d.flipOwnershipStructure ?? "individual",
        flipTaxBand: d.flipTaxBand ?? "higher",
        flipTaxTreatment: d.flipTaxTreatment ?? "trading",
        flipSaleMonths: d.flipSaleMonths ?? 3,
        flipHoldingMonths: d.flipHoldingMonths ?? 6,
      }
    case "r2sa":
      return {
        saOwnershipType: d.saOwnershipType ?? "own",
        saManagementFeePercent: d.saManagementFeePercent ?? 20,
        saMaintenancePercent: d.saMaintenancePercent ?? 5,
        saInsuranceAnnual: d.saInsuranceAnnual ?? 800,
        // Leave stays unset unless the user gave one: the engine derives it
        // from occupancy ÷ stay length (lib/saStays.ts).
        saAvgStaysPerMonth: d.saAvgStaysPerMonth,
        saAvgStayLengthNights: d.saAvgStayLengthNights ?? 3,
      }
    default:
      return {}
  }
}

/**
 * ARV basis to store after a switch (P1-11). An ARV the user kept or typed
 * keeps / becomes their own basis; an accepted rule-of-thumb or an empty
 * field is "assumed" — never silently presented as evidence.
 */
export function arvBasisFor(
  source: ArvSource,
  data: Pick<PropertyFormData, "arvBasis">,
): NonNullable<PropertyFormData["arvBasis"]> {
  switch (source) {
    case "existing":
      return data.arvBasis ?? "manual"
    case "comparables":
      return "comparables"
    case "user":
      return "manual"
    default:
      return "assumed"
  }
}
