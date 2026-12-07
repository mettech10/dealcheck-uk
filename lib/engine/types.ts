import type { ScoreResult } from "@/lib/dealScoring"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

export type AssumptionSource = "user" | "default"

export interface EngineAssumption {
  key: string
  label: string
  value: number | string
  source: AssumptionSource
}

export type EngineFlagSeverity = "deal_killer" | "warning" | "info"

export interface EngineFlag {
  code: string
  severity: EngineFlagSeverity
  message: string
}

export interface CashRoiCheck {
  value: number | null
  target: number
  pass: boolean
  basis: "annual_cashflow_over_money_in"
}

export type PriceToCompsBand =
  | "strong"
  | "acceptable"
  | "negotiate"
  | "do_not_proceed_at_asking"
  | "abort"

export interface BmvCheck {
  marketValue: number
  bmvPct: number
  target: number
  pass: boolean
  priceToCompsPct: number
  band: PriceToCompsBand
}

export interface Refinance75Check {
  endValue: number
  loanAt75: number
  totalCost: number
  cashReleased: number
  moneyLeftIn: number
  roiOnMoneyLeftIn: number | null
  roiInfinite: boolean
  pass: boolean
}

export interface FlipStackRow {
  pctOfEndValue: 100 | 95 | 90
  profit: number
}

export type TrafficLight = "green" | "amber" | "red"

export interface HmoTrafficLights {
  noi: number
  noiMarginPct: number
  noiMargin: TrafficLight
  netYieldPct: number
  netYield: TrafficLight
  cashOnCashPct: number
  cashOnCash: TrafficLight
}

export interface AffordabilityCheck {
  acceptedAnnualRent: number
  icr: number
  stressRatePct: number
  maxLoanByIcr: number
  maxLoanByLtv: number
  maxLoan: number
  binding: "icr" | "ltv"
}

export interface RentToRentCheck {
  monthlyProfit: number
  marginPct: number
  paybackMonths: number | null
  tests: { profit500: boolean; margin20: boolean; payback6: boolean }
  pass: boolean
}

export interface SaBreakEvenCheck {
  turnoverAtTarget: number
  profitAtTarget: number
  turnoverAt50: number
  profitAt50: number
  pass: boolean
}

export interface SdltCheck {
  amount: number
  method: "marginal"
  regime: "england_additional_dwelling" | "england_standard" | "non_residential"
  needsAdviserCheck: boolean
  reason?: string
}

export interface EngineChecks {
  cashRoi: CashRoiCheck
  bmv?: BmvCheck
  refinance75?: Refinance75Check
  flipStack?: FlipStackRow[]
  hmoTrafficLights?: HmoTrafficLights
  affordability?: AffordabilityCheck
  rentToRent?: RentToRentCheck
  saBreakEven?: SaBreakEvenCheck
  sdlt: SdltCheck
}

/** Flask POST /v1/engine/analyse body, before the client normalises it. */
export interface EngineAnalyseResponse {
  methodologyVersion: string
  engineVersion: string
  results: CalculationResults
  score: ScoreResult
  assumptions?: EngineAssumption[]
  checks?: EngineChecks
  flags?: EngineFlag[]
}

export interface EngineAnalysis {
  results: CalculationResults
  score: ScoreResult
  checks?: EngineChecks
  assumptions?: EngineAssumption[]
  flags?: EngineFlag[]
  methodologyVersion: string
  source: "local" | "flask"
}

export interface EngineErrorBody {
  code: string
  message: string
}

export interface EngineBatchRequestItem {
  id: string
  input: PropertyFormData
  backend?: object
}

export interface EngineBatchResult {
  id: string
  ok: boolean
  data?: EngineAnalysis
  error?: EngineErrorBody
}

export interface CompRow {
  address: string
  soldPrice: number
  soldDate: string
  floorAreaSqm: number | null
  similarity: 1 | 2 | 3 | 4 | 5
  distanceM: number
  source: string
}

export interface CompsValueResponse {
  methodologyVersion: string
  endValue: number | null
  method: "price_per_sqm" | "weighted_median"
  pricePerSqm: number | null
  compCount: number
  confidence: "high" | "medium" | "low" | "none"
  radiusM: number
  widened: boolean
  comps: CompRow[]
  adjustments: string[]
  excluded: string[]
  bmvPct: number | null
  priceToCompsPct: number | null
  band: PriceToCompsBand | null
}

export interface MethodologyResponse {
  methodologyVersion: string
  params: unknown
}
