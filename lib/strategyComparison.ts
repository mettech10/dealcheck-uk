/**
 * Side-by-side strategies (P3-13): the same property run as BTL, HMO,
 * BRRRR and serviced accommodation.
 *
 * Each column is built exactly as the strategy switcher would build it
 * (lib/strategyInputs.ts): carry the property over, apply that
 * strategy's defaults, and fill each missing strategy input with its
 * suggestion. Every input that was filled in rather than entered is
 * listed as an assumption, so the table never hides why columns differ.
 * Then the full engine runs: calculateAll + scoreDeal, the same calls a
 * single-strategy analysis makes. Pure.
 */
import { calculateAll } from "./calculations"
import { scoreDeal, type ScoreResult } from "./dealScoring"
import { buildScoringInput } from "./buildScoringInput"
import {
  STRATEGY_FIELDS,
  STRATEGY_META,
  arvBasisFor,
  strategyContext,
  strategyDefaults,
} from "./strategyInputs"
import type { BackendResults, CalculationResults, InvestmentType, PropertyFormData } from "./types"

export const COMPARE_STRATEGIES: InvestmentType[] = ["btl", "hmo", "brr", "r2sa"]

export type AssumedUnit = "gbp" | "gbp_pcm" | "gbp_night" | "pct" | "months" | "years" | "nights" | "count" | "text"

export interface AssumedInput {
  key: keyof PropertyFormData
  label: string
  value: number | string
  unit: AssumedUnit
  note: string
}

export function formatAssumed(a: Pick<AssumedInput, "value" | "unit">): string {
  if (typeof a.value !== "number") return String(a.value)
  const gbp = `£${Math.round(a.value).toLocaleString("en-GB")}`
  switch (a.unit) {
    case "gbp": return gbp
    case "gbp_pcm": return `${gbp}/mo`
    case "gbp_night": return `${gbp}/night`
    case "pct": return `${a.value}%`
    case "months": return `${a.value} months`
    case "years": return `${a.value} years`
    case "nights": return `${a.value} nights`
    default: return String(a.value)
  }
}

export interface StrategyColumn {
  strategy: InvestmentType
  name: string
  isCurrent: boolean
  data: PropertyFormData
  results: CalculationResults
  score: ScoreResult
  /** Cash-on-cash return, % (BRRRR: on money left in after refinance). */
  roi: number
  monthlyCashFlow: number
  /** Cash needed (BRRRR: money left in after refinance). */
  capitalRequired: number
  assumed: AssumedInput[]
}

const hasValue = (v: unknown): boolean =>
  typeof v === "number" ? Number.isFinite(v) && v > 0 : v !== undefined && v !== null && v !== ""

const DEFAULT_LABELS: Partial<Record<keyof PropertyFormData, [string, AssumedUnit]>> = {
  hmoLicenceCost: ["HMO licence cost", "gbp"],
  insurance: ["Insurance (yearly)", "gbp"],
  bridgingLTV: ["Bridging LTV", "pct"],
  bridgingMonthlyRate: ["Bridging rate (monthly)", "pct"],
  bridgingTermMonths: ["Bridging term", "months"],
  refinanceRate: ["Refinance rate", "pct"],
  refinanceTermYears: ["Refinance term", "years"],
  refurbContingencyPercent: ["Refurb contingency", "pct"],
  brrrExitStrategy: ["BRRRR exit", "text"],
  saOwnershipType: ["SA ownership", "text"],
  saManagementFeePercent: ["SA management fee", "pct"],
  saMaintenancePercent: ["SA maintenance", "pct"],
  saInsuranceAnnual: ["SA insurance (yearly)", "gbp"],
  saAvgStayLengthNights: ["Average stay length", "nights"],
}

function fieldUnit(prefix?: string, suffix?: string): AssumedUnit {
  if (prefix === "£") return suffix === "/mo" ? "gbp_pcm" : suffix === "/night" ? "gbp_night" : "gbp"
  if (suffix === "%") return "pct"
  return "count"
}

/**
 * Form data for `target`, as the switcher would build it when the user
 * accepts every suggestion. The current strategy is returned unchanged.
 */
export function dataForStrategy(
  data: PropertyFormData,
  target: InvestmentType,
  backendData?: BackendResults | null,
): { data: PropertyFormData; assumed: AssumedInput[] } {
  if (target === data.investmentType) return { data, assumed: [] }
  const ctx = strategyContext(backendData)
  const assumed: AssumedInput[] = []

  const defaults = strategyDefaults(target, data)
  for (const [k, v] of Object.entries(defaults) as Array<[keyof PropertyFormData, unknown]>) {
    if (v === undefined || hasValue(data[k])) continue
    const [label, unit] = DEFAULT_LABELS[k] ?? [String(k), "text" as AssumedUnit]
    assumed.push({ key: k, label, value: v as number | string, unit, note: "default" })
  }

  const inputs: Partial<PropertyFormData> = {}
  let arvSource: "existing" | "comparables" | "assumed" | null = null
  for (const f of STRATEGY_FIELDS[target]) {
    if (hasValue(data[f.key])) {
      if (f.key === "arv") arvSource = "existing"
      continue
    }
    let v = f.suggest(data, ctx)
    let note = "suggested default"
    if (f.key === "monthlyRent" && typeof v === "number") {
      note =
        data.roomCount && data.avgRoomRate && v === data.roomCount * data.avgRoomRate
          ? "rooms × room rent"
          : ctx.avgRent && v === ctx.avgRent
            ? "area rent average"
            : "0.5% of price a month (rule of thumb)"
    }
    if (f.key === "arv") {
      if (typeof v === "number" && v > 0) {
        arvSource = "comparables"
        note = "area sold average"
      } else if (f.estimate) {
        v = f.estimate.value(data)
        arvSource = "assumed"
        note = f.estimate.note
      }
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      ;(inputs as Record<string, number>)[f.key as string] = v
      assumed.push({ key: f.key, label: f.label, value: v, unit: fieldUnit(f.prefix, f.suffix), note })
    }
  }

  const merged: PropertyFormData = { ...data, ...defaults, ...inputs, investmentType: target }
  if (target === "brr" || target === "flip") merged.arvBasis = arvBasisFor(arvSource, data)
  return { data: merged, assumed }
}

const roiOf = (r: CalculationResults) => r.cashOnCashReturn ?? 0

/** One strategy's column: the same engine calls as a single-strategy run. */
export function runStrategy(
  data: PropertyFormData,
  target: InvestmentType,
  backendData?: BackendResults | null,
): StrategyColumn {
  const built = dataForStrategy(data, target, backendData)
  const results = calculateAll(built.data)
  const score = scoreDeal(buildScoringInput(built.data, results, backendData ?? undefined))
  return {
    strategy: target,
    name: STRATEGY_META[target].fullName,
    isCurrent: target === data.investmentType,
    data: built.data,
    results,
    score,
    roi: roiOf(results),
    monthlyCashFlow: results.monthlyCashFlow,
    capitalRequired: results.totalCapitalRequired,
    assumed: built.assumed,
  }
}

/**
 * All comparison columns. The current strategy's column can reuse the
 * page's own results and score so it matches the screen exactly.
 */
export function compareStrategies(
  data: PropertyFormData,
  backendData?: BackendResults | null,
  current?: { results: CalculationResults; score: ScoreResult },
  strategies: InvestmentType[] = COMPARE_STRATEGIES,
): StrategyColumn[] {
  return strategies.map((s) => {
    if (s === data.investmentType && current) {
      return {
        strategy: s,
        name: STRATEGY_META[s].fullName,
        isCurrent: true,
        data,
        results: current.results,
        score: current.score,
        roi: roiOf(current.results),
        monthlyCashFlow: current.results.monthlyCashFlow,
        capitalRequired: current.results.totalCapitalRequired,
        assumed: [],
      }
    }
    return runStrategy(data, s, backendData)
  })
}
