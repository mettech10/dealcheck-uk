/**
 * Unified deal-scoring engine.
 *
 * Replaces the per-strategy scorers (Flask `calculate_deal_score`, local
 * `calculateBRRRRDealScore`, `calculateFlipDealScore`, the inline Dev
 * score in `developmentCalculations.ts`). Runs client-side so it has
 * access to the full analysis response — Article 4, benchmarks,
 * comparables, Airroi — alongside the form inputs.
 *
 * Each strategy scores out of 100, built from 4 weighted categories
 * with sub-factors. Hard caps enforce honesty: a deal with Article 4
 * active, a short lease, a runaway SA occupancy assumption, or a
 * non-viable development cannot escape its ceiling regardless of how
 * good the surface metrics look.
 *
 * Public surface: `scoreDeal(input: ScoringInput): ScoreResult`.
 * Per-strategy scorers (`scoreBtl`, `scoreHmo`, …) are also exported
 * for direct testing.
 *
 * See plan-sections 3–8 for the per-strategy rubrics; section 9 for
 * the input contract; section 10 for the UI integration.
 */
import { bandFromTotal, type ScoreColour } from "./score-bands"

// ── Public types ─────────────────────────────────────────────────────

import { ARV_ASSUMED_FLAG } from "./arvBasis"

export type StrategyKey = "btl" | "hmo" | "brr" | "flip" | "r2sa" | "development"

export type HmoDemandLevel = "high" | "moderate" | "low" | "unknown"
export type Article4Status = "active" | "proposed" | "none" | "unknown"
export type TenureKey = "freehold" | "leasehold" | "unknown"
export type ConditionKey =
  | "excellent"
  | "good"
  | "cosmetic"
  | "full-refurb"
  | "structural"
  | "unknown"

export interface ScoringInput {
  // ── Strategy ──
  strategy: StrategyKey

  // ── Financial metrics (all strategies share these) ──
  grossYield: number              // %
  netYield: number                // %
  monthlyCashflow: number         // £/mo
  cashOnCashRoi: number           // %
  totalCapitalRequired: number    // £
  purchasePrice: number           // £
  sdlt: number                    // £ paid in SDLT
  mortgageLtv: number             // %

  // ── Property details ──
  tenure: TenureKey
  leaseYearsRemaining?: number    // leasehold only
  bedrooms: number
  condition: ConditionKey
  numberOfRooms?: number          // HMO

  // ── Market data (from API response) ──
  avgSoldPriceArea?: number       // £ (sold comps median)
  soldComparablesCount?: number
  rentalComparablesCount?: number
  areaVoidRate?: number           // %
  areaPriceGrowth5yr?: number     // % pa
  areaGrossYieldMedian?: number   // %
  nationalYieldMedian?: number    // %
  houseValuationEstimate?: number // £ (AVM)

  // ── Article 4 (from article4Engine response) ──
  article4Status: Article4Status

  // ── HMO-specific ──
  hmoRoomDemand?: HmoDemandLevel
  avgRoomRentMarket?: number      // £/mo per room
  userRentPerRoom?: number        // £/mo per room

  // ── BRRRR-specific ──
  brrrExitStrategy?: "btl" | "hmo" | "sa" // post-refinance rental exit (default btl)
  capitalRecoveredPct?: number    // %
  cashLeftIn?: number             // £
  arvUpliftMultiple?: number      // (ARV - purchase) / refurbTotal
  arvVsPurchasePct?: number       // %
  bridgingTermMonths?: number
  refinanceLtv?: number           // %
  postRefiCashflow?: number       // £/mo
  yieldOnArv?: number             // %
  roce?: number                   // %

  // ── Flip-specific ──
  netProfit?: number              // £ post-tax
  netRoi?: number                 // %
  profitMarginPct?: number        // % of ARV
  rule70Passes?: boolean
  arvCompsCount?: number
  /** BRRRR/Flip: ARV is an assumption, not user/comparables evidence (P1-11). */
  arvAssumed?: boolean
  /** BTL/HMO/BRRRR: the assumed loan fails the lender ICR stress test (P2-04). */
  icrFails?: boolean
  contingencyPct?: number         // %
  totalCostVsArvPct?: number      // % (totalCost / ARV × 100)
  flipMonths?: number
  flipAreaPriceGrowth?: number    // % pa
  flipSoldComps?: number

  // ── SA / R2SA-specific ──
  monthlyNetProfit?: number       // £
  revenueToCostsRatio?: number    // ratio
  airroiOccupancyAvg?: number     // % market average
  userOccupancyRate?: number      // % user assumption
  airroiNightlyRate?: number      // £ market average
  userNightlyRate?: number        // £
  activeListingsArea?: number
  breakEvenOccupancy?: number     // %
  ownershipType?: "own" | "rent-to-sa" | "rent-to-sa-no-consent"
  platformFeePct?: number         // %
  capitalPaybackMonths?: number   // months
  saArticle4Risk?: "none" | "some" | "active" // 90-night rule etc.

  // ── Development-specific ──
  profitOnGdv?: number            // %
  profitOnCost?: number           // %
  ltgdv?: number                  // %
  ltc?: number                    // %
  roe?: number                    // %
  irr?: number                    // %
  landVsRlvPct?: number           // (landPrice / RLV) × 100
  gdvCompsCount?: number
  planningStatus?:
    | "full-planning"
    | "outline"
    | "pre-application"
    | "no-planning"
    | "permitted-development"
    | "lapsed"
  constructionType?:
    | "new-build-traditional"
    | "new-build-timber-frame"
    | "new-build-modular"
    | "conversion"
    | "extension"
    | "refurbishment"
    | "demolition-and-build"
  devSiteType?:
    | "greenfield"
    | "brownfield"
    | "existing-building"
    | "demolition-and-build"
    | "land-only"
  absorptionMarket?: "active" | "moderate" | "slow" | "unknown"
}

export interface ScoreFactor {
  name: string
  score: number
  maxScore: number
  value: string          // human-readable rendering of the input
  note?: string
}

export interface ScoreCategory {
  name: string
  score: number
  maxScore: number
  factors: ScoreFactor[]
}

export interface CriticalFlag {
  type: string
  message: string
  impact: string
}

export type { ScoreColour } from "./score-bands"

/**
 * A change applied after the category points are added up: a hard cap,
 * a penalty, or the comparables modifier. `points` is signed, so
 * sum(categories) + sum(adjustments) === total (P3-13).
 */
export interface ScoreAdjustment {
  kind: "cap" | "penalty" | "comps"
  label: string
  points: number
}

export interface ScoreResult {
  total: number
  label: string
  colour: ScoreColour
  categories: ScoreCategory[]
  warnings: string[]
  criticalFlags: CriticalFlag[]
  /** Itemised post-sum changes. Absent on scores from older sources. */
  adjustments?: ScoreAdjustment[]
}

// ── Helpers ──────────────────────────────────────────────────────────

const fmtPct = (n: number, dp = 1) => `${n.toFixed(dp)}%`
const fmtGbp = (n: number) =>
  n >= 0
    ? `£${Math.round(n).toLocaleString("en-GB")}`
    : `-£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`

/**
 * Tier scorer — picks the points awarded based on which threshold band
 * the value lands in. Bands must be ordered from BEST to WORST.
 * Each band is `[threshold, points]` and matches when value ≥ threshold
 * (or ≤ for inverted scoring — pass `inverted: true`).
 */
function tierScore(
  value: number,
  bands: Array<[number, number]>,
  opts?: { inverted?: boolean },
): number {
  for (const [threshold, points] of bands) {
    if (opts?.inverted ? value <= threshold : value >= threshold) {
      return points
    }
  }
  return 0
}

/** Re-banding lives in lib/score-bands.ts (the one score scale). Re-exported
 *  so post-scoring modifiers (e.g. the comps adjustment) and existing imports
 *  keep working. */
export { bandFromTotal } from "./score-bands"

function sumCategories(categories: ScoreCategory[]): number {
  return categories.reduce((s, c) => s + c.score, 0)
}

function clampMax(
  total: number,
  cap: number,
  reason: string,
  warnings: string[],
  adjustments: ScoreAdjustment[],
): number {
  if (total > cap) {
    warnings.push(`Score capped at ${cap} — ${reason}`)
    adjustments.push({ kind: "cap", label: `Capped at ${cap}: ${reason}`, points: cap - total })
    return cap
  }
  return total
}

// ── Hard-cap logic (Section 10 step 3) ───────────────────────────────

function applyHardCaps(
  total: number,
  input: ScoringInput,
  warnings: string[],
  criticalFlags: CriticalFlag[],
  adjustments: ScoreAdjustment[],
): number {
  let t = total

  // Article 4 + HMO → cap 70. Applies to a standalone HMO, OR a BRRRR deal
  // whose exit strategy is HMO (the conversion needs planning either way).
  const hmoExposure =
    input.strategy === "hmo" ||
    (input.strategy === "brr" && input.brrrExitStrategy === "hmo")
  if (hmoExposure && input.article4Status === "active") {
    t = clampMax(t, 70, "Article 4 active in this area", warnings, adjustments)
    criticalFlags.push({
      type: "article4_hmo",
      message: "⚠ Article 4 Direction In Force",
      impact:
        "HMO conversion requires full planning permission in this area. Planning is NOT guaranteed and adds cost (£500–2,000+), time (8–16 weeks minimum), and risk to this deal. The council may refuse permission if HMO concentration is already high.",
    })
  }

  // Short lease → cap 50 (all strategies on leasehold property)
  if (
    input.tenure === "leasehold" &&
    typeof input.leaseYearsRemaining === "number" &&
    input.leaseYearsRemaining < 70
  ) {
    t = clampMax(t, 50, "Lease under 70 years remaining", warnings, adjustments)
    criticalFlags.push({
      type: "short_lease",
      message: "⚠ Short Lease — Mortgage Risk",
      impact: `Properties with less than 70 years remaining on the lease are difficult or impossible to mortgage. Most lenders require 70+ years at application, or 85+ years for good rates. You have ${input.leaseYearsRemaining} years remaining. Factor in lease extension costs (£5,000–30,000+) or reconsider.`,
    })
  }

  // SA occupancy overestimate → cap 60
  if (
    input.strategy === "r2sa" &&
    typeof input.userOccupancyRate === "number" &&
    typeof input.airroiOccupancyAvg === "number" &&
    input.airroiOccupancyAvg > 0 &&
    input.userOccupancyRate > input.airroiOccupancyAvg * 1.2
  ) {
    t = clampMax(
      t,
      60,
      "Occupancy assumption > 20% above area market average",
      warnings,
      adjustments,
    )
    criticalFlags.push({
      type: "sa_occupancy_risk",
      message: "⚠ Occupancy Assumption Above Market Average",
      impact: `Your assumed occupancy (${input.userOccupancyRate.toFixed(0)}%) is significantly above the Airroi market average for this area (${input.airroiOccupancyAvg.toFixed(0)}%). Most SA investors overestimate occupancy. The deal may not work at realistic occupancy — check break-even occupancy below.`,
    })
  }

  // Negative cashflow (cap 55 if cashflow < -£200)
  if (input.monthlyCashflow < -200) {
    t = clampMax(t, 55, "Monthly cashflow below -£200", warnings, adjustments)
    criticalFlags.push({
      type: "negative_cashflow",
      message: "⚠ Negative Monthly Cash Flow",
      impact: `This deal costs you ${fmtGbp(Math.abs(input.monthlyCashflow))} per month after all expenses. You will need personal income to fund this shortfall. This is only sustainable if you are confident in capital appreciation.`,
    })
  } else if (input.monthlyCashflow < 0) {
    // Soft warning only — no cap
    criticalFlags.push({
      type: "negative_cashflow",
      message: "⚠ Negative Monthly Cash Flow",
      impact: `This deal costs you ${fmtGbp(Math.abs(input.monthlyCashflow))} per month after all expenses. Manageable, but you'll need to fund the shortfall from personal income.`,
    })
  }

  // Development not viable (cap 40)
  if (
    input.strategy === "development" &&
    typeof input.profitOnGdv === "number" &&
    input.profitOnGdv < 10
  ) {
    t = clampMax(t, 40, "Profit on GDV below 10%", warnings, adjustments)
    criticalFlags.push({
      type: "dev_not_viable",
      message: "⚠ Scheme Not Viable at Current Inputs",
      impact: `The projected profit on GDV (${fmtPct(input.profitOnGdv)}) is below the minimum industry benchmark of 20%. Lenders will not finance this scheme without improved margins. The land price may need to be renegotiated.`,
    })
  }

  // Development LTGDV too high
  if (
    input.strategy === "development" &&
    typeof input.ltgdv === "number" &&
    input.ltgdv > 70
  ) {
    criticalFlags.push({
      type: "ltgdv_too_high",
      message: "⚠ LTGDV Exceeds Lender Maximum",
      impact: `Your Loan to GDV is ${fmtPct(input.ltgdv)}, above the typical lender maximum of 65–70%. Development finance will be very difficult to secure at this level. Reduce the loan amount or increase the GDV.`,
    })
  }

  // Purchase above market
  if (
    input.avgSoldPriceArea &&
    input.avgSoldPriceArea > 0 &&
    input.purchasePrice > input.avgSoldPriceArea * 1.02
  ) {
    const overpct = ((input.purchasePrice - input.avgSoldPriceArea) /
      input.avgSoldPriceArea) * 100
    criticalFlags.push({
      type: "above_market",
      message: "⚠ Purchase Price Above Comparable Sales",
      impact: `Sold comparables in this area average ${fmtGbp(input.avgSoldPriceArea)}, ${fmtPct(overpct)} below your purchase price of ${fmtGbp(input.purchasePrice)}. You may be overpaying. Negotiate or commission a RICS valuation before proceeding.`,
    })
  }

  return t
}

// ── BTL scorer ───────────────────────────────────────────────────────

// ── Lender ICR flag (P2-04) — a flag, never a score cap ─────────────

export const ICR_FAIL_FLAG = "Loan exceeds ICR-based maximum"

function pushIcrFlag(input: ScoringInput, criticalFlags: CriticalFlag[]): void {
  if (!input.icrFails) return
  criticalFlags.push({
    type: "icr_fail",
    message: ICR_FAIL_FLAG,
    impact:
      "At the lender's stressed rate the rent does not cover the interest by the required ratio, so a lender is unlikely to lend this amount. Increase the deposit, find more rent, or check a 5-year fix.",
  })
}

export function scoreBtl(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Financial Returns (35) ──
  const gy = tierScore(input.grossYield, [
    [8, 15], [6, 11], [4, 7], [3, 3],
  ])
  const cf = tierScore(input.monthlyCashflow, [
    [300, 12], [150, 9], [0, 5], [-100, 2],
  ])
  const coc = tierScore(input.cashOnCashRoi, [
    [8, 8], [5, 6], [3, 3], [1, 1],
  ])
  const cat1: ScoreCategory = {
    name: "Financial Returns",
    score: gy + cf + coc,
    maxScore: 35,
    factors: [
      f(gy, 15, "Gross Yield", fmtPct(input.grossYield)),
      f(cf, 12, "Monthly Cashflow", fmtGbp(input.monthlyCashflow)),
      f(coc, 8, "Cash-on-Cash ROI", fmtPct(input.cashOnCashRoi)),
    ],
  }

  // ── Category 2 — Market Position (25) ──
  let pvm = 0
  let pvmValue = "No comparables data"
  if (input.avgSoldPriceArea && input.avgSoldPriceArea > 0) {
    const diff = (input.purchasePrice - input.avgSoldPriceArea) / input.avgSoldPriceArea
    if (diff <= -0.2) pvm = 12
    else if (diff <= -0.1) pvm = 9
    else if (diff < 0) pvm = 6
    else if (diff <= 0.02) pvm = 3
    else pvm = 0
    pvmValue = `${fmtPct(diff * 100)} vs area avg ${fmtGbp(input.avgSoldPriceArea)}`
  }

  let demand = 0
  let demandValue = "No data"
  const rentComps = input.rentalComparablesCount ?? 0
  const voidPct = input.areaVoidRate
  if (rentComps >= 10 && (voidPct ?? 100) < 3) {
    demand = 8
    demandValue = `${rentComps} rental comps · void ${fmtPct(voidPct ?? 0)}`
  } else if (rentComps >= 5 || (voidPct !== undefined && voidPct < 5)) {
    demand = 5
    demandValue = `${rentComps} rental comps${
      voidPct !== undefined ? ` · void ${fmtPct(voidPct)}` : ""
    }`
  } else if (rentComps >= 1) {
    demand = 2
    demandValue = `${rentComps} rental comps`
  }

  const growth = tierScore(input.areaPriceGrowth5yr ?? 0, [
    [5, 5], [3, 3], [1, 1],
  ])
  const cat2: ScoreCategory = {
    name: "Market Position",
    score: pvm + demand + growth,
    maxScore: 25,
    factors: [
      f(pvm, 12, "Purchase vs Market", pvmValue),
      f(demand, 8, "Rental Demand", demandValue),
      f(
        growth,
        5,
        "Area Price Growth (5yr)",
        input.areaPriceGrowth5yr !== undefined
          ? `${fmtPct(input.areaPriceGrowth5yr)} pa`
          : "No data",
      ),
    ],
  }

  // ── Category 3 — Risk Factors (25) ──
  const ltv = tierScore(input.mortgageLtv, [
    [65, 8], [75, 5], [80, 2],
  ], { inverted: true })

  let lease = 7
  let leaseValue = "Freehold"
  if (input.tenure === "leasehold") {
    const yrs = input.leaseYearsRemaining ?? 0
    if (yrs >= 125) lease = 6
    else if (yrs >= 85) lease = 4
    else if (yrs >= 70) lease = 1
    else lease = 0
    leaseValue = `Leasehold · ${yrs}yr remaining`
  }

  const condScore: Record<ConditionKey, number> = {
    excellent: 5,
    good: 4,
    cosmetic: 2,
    "full-refurb": 1,
    structural: 0,
    unknown: 2,
  }
  const condPts = condScore[input.condition]
  const condLabel: Record<ConditionKey, string> = {
    excellent: "Excellent / Move-in ready",
    good: "Good — minor cosmetic",
    cosmetic: "Needs cosmetic work",
    "full-refurb": "Needs full refurb",
    structural: "Structural works",
    unknown: "Condition not specified",
  }

  let yieldVsBmk = 0
  let yvbValue = "No benchmark"
  if (input.areaGrossYieldMedian && input.areaGrossYieldMedian > 0) {
    const ratio = input.grossYield / input.areaGrossYieldMedian
    if (ratio >= 1.5) yieldVsBmk = 5
    else if (ratio >= 1.2) yieldVsBmk = 4
    else if (ratio >= 1.0) yieldVsBmk = 3
    else if (ratio >= 0.8) yieldVsBmk = 1
    yvbValue = `${fmtPct(ratio * 100, 0)} of area median (${fmtPct(input.areaGrossYieldMedian)})`
  }

  const cat3: ScoreCategory = {
    name: "Risk Factors",
    score: ltv + lease + condPts + yieldVsBmk,
    maxScore: 25,
    factors: [
      f(ltv, 8, "Mortgage LTV", fmtPct(input.mortgageLtv, 0)),
      f(lease, 7, "Tenure / Lease", leaseValue),
      f(condPts, 5, "Property Condition", condLabel[input.condition]),
      f(yieldVsBmk, 5, "Yield vs Area Benchmark", yvbValue),
    ],
  }

  // ── Category 4 — Deal Fundamentals (15) ──
  const sdltRatio = input.purchasePrice > 0
    ? (input.sdlt / input.purchasePrice) * 100
    : 0
  const sdltPts = tierScore(sdltRatio, [
    [3, 5], [5, 3], [8, 1],
  ], { inverted: true })

  const capitalPts = tierScore(input.totalCapitalRequired, [
    [30000, 5], [60000, 4], [100000, 2], [150000, 1],
  ], { inverted: true })

  let nationalPts = 0
  let nationalValue = "No national benchmark"
  if (input.nationalYieldMedian && input.areaGrossYieldMedian) {
    if (input.areaGrossYieldMedian > input.nationalYieldMedian) nationalPts = 5
    else if (input.areaGrossYieldMedian >= input.nationalYieldMedian * 0.95)
      nationalPts = 3
    else nationalPts = 1
    nationalValue = `Area ${fmtPct(input.areaGrossYieldMedian)} vs Nat. ${fmtPct(input.nationalYieldMedian)}`
  }

  const cat4: ScoreCategory = {
    name: "Deal Fundamentals",
    score: sdltPts + capitalPts + nationalPts,
    maxScore: 15,
    factors: [
      f(sdltPts, 5, "SDLT Efficiency", `${fmtPct(sdltRatio, 1)} of purchase`),
      f(capitalPts, 5, "Capital Required", fmtGbp(input.totalCapitalRequired)),
      f(nationalPts, 5, "Area vs National Yield", nationalValue),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  const rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []
  pushIcrFlag(input, criticalFlags)
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label, colour } = bandFromTotal(total)

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── HMO scorer ───────────────────────────────────────────────────────

export function scoreHmo(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Financial Returns (30) ──
  const gy = tierScore(input.grossYield, [
    [12, 12], [9, 9], [7, 6], [5, 3],
  ])
  const cf = tierScore(input.monthlyCashflow, [
    [600, 10], [400, 8], [200, 5], [0, 2],
  ])
  const coc = tierScore(input.cashOnCashRoi, [
    [12, 8], [8, 6], [5, 3],
  ])
  const cat1: ScoreCategory = {
    name: "Financial Returns",
    score: gy + cf + coc,
    maxScore: 30,
    factors: [
      f(gy, 12, "Gross HMO Yield", fmtPct(input.grossYield)),
      f(cf, 10, "Monthly Cashflow", fmtGbp(input.monthlyCashflow)),
      f(coc, 8, "Cash-on-Cash ROI", fmtPct(input.cashOnCashRoi)),
    ],
  }

  // ── Category 2 — HMO Market Factors (30) ──
  let a4 = 0
  let a4Value = "Status unknown"
  switch (input.article4Status) {
    case "none":
      a4 = 15
      a4Value = "No Article 4 in this area"
      break
    case "proposed":
      a4 = 5
      a4Value = "Article 4 proposed / in consultation"
      break
    case "active":
      a4 = 0
      a4Value = "⚠ Article 4 ACTIVE — see warning"
      break
    case "unknown":
    default:
      a4 = 2
      a4Value = "Article 4 status not confirmed"
  }

  let demand = 2
  let demandValue = "No demand data"
  switch (input.hmoRoomDemand) {
    case "high":
      demand = 8
      demandValue = "HIGH demand"
      break
    case "moderate":
      demand = 5
      demandValue = "MODERATE demand"
      break
    case "low":
      demand = 1
      demandValue = "LOW demand"
      break
  }

  let rentVsMkt = 0
  let rentVsMktValue = "No market average"
  if (input.userRentPerRoom && input.avgRoomRentMarket && input.avgRoomRentMarket > 0) {
    const ratio = input.userRentPerRoom / input.avgRoomRentMarket
    if (ratio >= 1.1) rentVsMkt = 7
    else if (ratio >= 0.9) rentVsMkt = 5
    else if (ratio >= 0.8) rentVsMkt = 2
    else rentVsMkt = 0
    rentVsMktValue = `${fmtGbp(input.userRentPerRoom)}/rm vs market ${fmtGbp(input.avgRoomRentMarket)} (${fmtPct((ratio - 1) * 100, 0)})`
  }

  const cat2: ScoreCategory = {
    name: "HMO Market Factors",
    score: a4 + demand + rentVsMkt,
    maxScore: 30,
    factors: [
      f(a4, 15, "Article 4 Status", a4Value),
      f(demand, 8, "HMO Room Demand", demandValue),
      f(rentVsMkt, 7, "Room Rent vs Market", rentVsMktValue),
    ],
  }

  // ── Category 3 — Risk Factors (25) ──
  const rooms = input.numberOfRooms ?? input.bedrooms
  let licence = 0
  let licenceValue = `${rooms} rooms`
  if (rooms >= 5 && input.article4Status !== "active") {
    licence = 10
    licenceValue = `${rooms} rooms · mandatory licence · no A4`
  } else if (rooms >= 5 && input.article4Status === "active") {
    licence = 2
    licenceValue = `${rooms} rooms · mandatory licence · A4 active`
  } else if (rooms === 4) {
    licence = 7
    licenceValue = `${rooms} rooms · possibly additional licensing tier`
  } else if (rooms === 3) {
    licence = 8
    licenceValue = `${rooms} rooms (C4 — may not need licence)`
  }

  const beds = input.bedrooms
  let suit = 0
  let suitValue = `${beds} bedrooms`
  if (beds >= 5) suit = 8
  else if (beds === 4) suit = 6
  else if (beds === 3) suit = 3

  let ltv = 0
  let ltvValue = `${fmtPct(input.mortgageLtv, 0)}`
  if (input.mortgageLtv <= 65) ltv = 7
  else if (input.mortgageLtv <= 75) ltv = 4

  const cat3: ScoreCategory = {
    name: "Risk Factors",
    score: licence + suit + ltv,
    maxScore: 25,
    factors: [
      f(licence, 10, "HMO Licence Risk", licenceValue),
      f(suit, 8, "Property Suitability", suitValue),
      f(ltv, 7, "Mortgage LTV", ltvValue),
    ],
  }

  // ── Category 4 — Deal Fundamentals (15) ──
  let pvm = 0
  let pvmValue = "No comparables"
  if (input.avgSoldPriceArea && input.avgSoldPriceArea > 0) {
    const diff = (input.purchasePrice - input.avgSoldPriceArea) / input.avgSoldPriceArea
    if (diff <= -0.15) pvm = 8
    else if (diff <= -0.05) pvm = 5
    else if (diff <= 0.02) pvm = 3
    pvmValue = `${fmtPct(diff * 100, 1)} vs area avg`
  }

  let yvb = 0
  let yvbValue = "No benchmark"
  if (input.areaGrossYieldMedian && input.areaGrossYieldMedian > 0) {
    const ratio = input.grossYield / input.areaGrossYieldMedian
    if (ratio >= 2.0) yvb = 7
    else if (ratio >= 1.5) yvb = 5
    else if (ratio >= 1.0) yvb = 3
    yvbValue = `${fmtPct(ratio * 100, 0)} of area median`
  }

  const cat4: ScoreCategory = {
    name: "Deal Fundamentals",
    score: pvm + yvb,
    maxScore: 15,
    factors: [
      f(pvm, 8, "Purchase vs Area Avg", pvmValue),
      f(yvb, 7, "Yield vs Area Benchmark", yvbValue),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  const rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []
  pushIcrFlag(input, criticalFlags)
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label, colour } = bandFromTotal(total)

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── BRRRR scorer ─────────────────────────────────────────────────────

export function scoreBrrrr(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Capital Recycling (30) ──
  const capRec = input.capitalRecoveredPct ?? 0
  let capPts = 0
  if (capRec >= 100) capPts = 20
  else if (capRec >= 85) capPts = 16
  else if (capRec >= 70) capPts = 11
  else if (capRec >= 50) capPts = 6
  else if (capRec >= 25) capPts = 2

  const left = input.cashLeftIn ?? 0
  let leftPts = 0
  if (left <= 0) leftPts = 10
  else if (left <= 15000) leftPts = 8
  else if (left <= 30000) leftPts = 5
  else if (left <= 50000) leftPts = 2

  const cat1: ScoreCategory = {
    name: "Capital Recycling",
    score: capPts + leftPts,
    maxScore: 30,
    factors: [
      f(capPts, 20, "Capital Recovered %", fmtPct(capRec, 0)),
      f(leftPts, 10, "Cash Left In Deal", fmtGbp(left)),
    ],
  }

  // ── Category 2 — Refurb & Value (25) ──
  const uplift = input.arvUpliftMultiple ?? 0
  let upliftPts = 0
  if (uplift >= 3) upliftPts = 12
  else if (uplift >= 2) upliftPts = 9
  else if (uplift >= 1.5) upliftPts = 5
  else if (uplift >= 1) upliftPts = 2

  const arvVp = input.arvVsPurchasePct ?? 0
  let arvPts = 0
  if (arvVp >= 50) arvPts = 8
  else if (arvVp >= 30) arvPts = 6
  else if (arvVp >= 20) arvPts = 4
  else if (arvVp >= 10) arvPts = 2

  // Refurb realism — heuristic: if condition is full-refurb/structural
  // and contingency was set ≥10%, treat as aligned.
  const refurbCond = input.condition
  const cont = input.contingencyPct ?? 0
  let realism = 0
  let realismValue = "Budget assessment unavailable"
  if (refurbCond === "full-refurb" || refurbCond === "structural") {
    if (cont >= 15) {
      realism = 5
      realismValue = `${refurbCond} works with ${fmtPct(cont, 0)} contingency`
    } else if (cont >= 10) {
      realism = 3
      realismValue = `${refurbCond} works · contingency ${fmtPct(cont, 0)} (light)`
    } else {
      realism = 0
      realismValue = `${refurbCond} works · only ${fmtPct(cont, 0)} contingency — underestimated`
    }
  } else if (refurbCond === "cosmetic" || refurbCond === "good") {
    realism = 5
    realismValue = `${refurbCond} works · budget aligns`
  } else if (refurbCond === "excellent") {
    realism = 5
    realismValue = "Excellent condition — minimal refurb needed"
  } else {
    realism = 2
    realismValue = "Condition not specified — verify budget"
  }

  const cat2: ScoreCategory = {
    name: "Refurb & Value",
    score: upliftPts + arvPts + realism,
    maxScore: 25,
    factors: [
      f(upliftPts, 12, "Refurb Uplift Multiple", `${uplift.toFixed(2)}×`),
      f(arvPts, 8, "ARV vs Purchase", fmtPct(arvVp, 1)),
      f(realism, 5, "Refurb Budget Realism", realismValue),
    ],
  }

  // ── Category 3 — Post-Refi Position (25) ──
  // The exit strategy changes what "good" looks like post-refinance:
  //   BTL → yield on ARV benchmarked at 4-8%
  //   HMO → multi-room income, yield benchmarked higher (6-12%)
  //   SA  → income is driven by monthly profit, not yield; the Yield-on-ARV
  //         factor is replaced by a monthly-profit factor.
  const exit = input.brrrExitStrategy ?? "btl"
  const isSaExit = exit === "sa"
  const isHmoExit = exit === "hmo"

  const postCf = input.postRefiCashflow ?? input.monthlyCashflow
  const postCfPts = tierScore(postCf, [
    [400, 12], [200, 9], [100, 5], [0, 2],
  ])

  const yArv = input.yieldOnArv ?? 0
  // Per-exit yield-on-ARV benchmarks. SA exits don't use yield — that factor
  // is folded into a stricter monthly-profit assessment below.
  let yArvPts: number
  let yArvName: string
  let yArvValue: string
  if (isSaExit) {
    // SA: reward strong monthly profit instead of a yield figure.
    yArvPts = tierScore(postCf, [
      [800, 8], [500, 6], [250, 3], [0, 1],
    ])
    yArvName = "SA Monthly Profit"
    yArvValue = fmtGbp(postCf)
  } else if (isHmoExit) {
    yArvPts = tierScore(yArv, [
      [12, 8], [9, 6], [6, 3],
    ])
    yArvName = "Yield on ARV (HMO)"
    yArvValue = fmtPct(yArv)
  } else {
    yArvPts = tierScore(yArv, [
      [8, 8], [6, 6], [4, 3],
    ])
    yArvName = "Yield on ARV"
    yArvValue = fmtPct(yArv)
  }

  const roce = input.roce ?? 0
  let rocePts = 0
  if (roce >= 200 || left <= 0) rocePts = 5
  else if (roce >= 100) rocePts = 3
  else if (roce >= 50) rocePts = 1

  const cat3: ScoreCategory = {
    name: "Post-Refi Position",
    score: postCfPts + yArvPts + rocePts,
    maxScore: 25,
    factors: [
      f(postCfPts, 12, "Post-Refi Cashflow", fmtGbp(postCf)),
      f(yArvPts, 8, yArvName, yArvValue),
      f(rocePts, 5, "ROCE", `${fmtPct(roce, 0)}`),
    ],
  }

  // ── Category 4 — Risk Factors (20) ──
  const bridge = input.bridgingTermMonths ?? 0
  let bridgePts = 0
  if (bridge <= 4) bridgePts = 8
  else if (bridge <= 6) bridgePts = 6
  else if (bridge <= 9) bridgePts = 3

  const refiLtv = input.refinanceLtv ?? 75
  let refiPts = 0
  if (refiLtv <= 65) refiPts = 7
  else if (refiLtv <= 72) refiPts = 4
  else if (refiLtv <= 75) refiPts = 2

  // Article 4 only matters when the BRRRR exit is HMO (planning risk on the
  // conversion). Use the explicit exit strategy; fall back to a room-count
  // proxy for older clients that didn't send brrrExitStrategy.
  const hmoExit = isHmoExit || (exit === "btl" && (input.numberOfRooms ?? input.bedrooms) >= 4 && input.brrrExitStrategy === undefined)
  let a4Pts = 5
  let a4Value = isSaExit ? "SA exit — Article 4 N/A" : "BRRRR exit not HMO"
  if (hmoExit) {
    if (input.article4Status === "active") {
      a4Pts = 0
      a4Value = "Article 4 active + HMO exit"
    } else if (input.article4Status === "none") {
      a4Pts = 5
      a4Value = "No A4 — HMO exit viable"
    } else {
      a4Pts = 2
      a4Value = "A4 status unconfirmed"
    }
  }

  const cat4: ScoreCategory = {
    name: "Risk Factors",
    score: bridgePts + refiPts + a4Pts,
    maxScore: 20,
    factors: [
      f(bridgePts, 8, "Bridging Term Risk", `${bridge} months`),
      f(refiPts, 7, "Refinance LTV", fmtPct(refiLtv, 0)),
      f(a4Pts, 5, "Article 4 for HMO Exit", a4Value),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  let rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []

  // SA-exit occupancy realism — UK serviced accommodation rarely sustains
  // occupancy much above ~70-75%. An optimistic assumption inflates the whole
  // model, so dock 10 points (and flag it) when the user assumes > 80%.
  if (isSaExit && typeof input.userOccupancyRate === "number" && input.userOccupancyRate > 80) {
    const before = rawTotal
    rawTotal = Math.max(0, rawTotal - 10)
    adjustments.push({ kind: "penalty", label: "Optimistic SA occupancy (above 80%)", points: rawTotal - before })
    warnings.push(
      `SA occupancy of ${input.userOccupancyRate.toFixed(0)}% is optimistic for UK serviced accommodation (sustainable average ~65-75%). Score reduced by 10 — re-check at a realistic occupancy.`,
    )
    criticalFlags.push({
      type: "sa_occupancy_risk",
      message: "⚠ Optimistic SA Occupancy Assumption",
      impact: `Your assumed occupancy (${input.userOccupancyRate.toFixed(0)}%) is above the sustainable UK SA range (~65-75%). The post-refinance SA income — and therefore this score — may not hold at realistic occupancy.`,
    })
  }

  pushIcrFlag(input, criticalFlags)
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label: baseLabel, colour } = bandFromTotal(total)

  // Verdict label carries the exit so the UI can show "Strong BRRRR → HMO".
  const exitLabel = isSaExit ? "SA" : isHmoExit ? "HMO" : "BTL"
  const label = total >= 70 ? `Strong BRRRR → ${exitLabel}` : `${baseLabel} (BRRRR → ${exitLabel})`

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── Flip scorer ──────────────────────────────────────────────────────

export function scoreFlip(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Profit Metrics (35) ──
  const np = input.netProfit ?? 0
  let npPts = 0
  if (np >= 50000) npPts = 15
  else if (np >= 30000) npPts = 12
  else if (np >= 20000) npPts = 8
  else if (np >= 10000) npPts = 4
  else if (np >= 5000) npPts = 1

  const nr = input.netRoi ?? 0
  const nrPts = tierScore(nr, [
    [25, 12], [15, 9], [10, 5], [5, 2],
  ])

  const pm = input.profitMarginPct ?? 0
  const pmPts = tierScore(pm, [
    [15, 8], [10, 6], [7, 3], [4, 1],
  ])

  const cat1: ScoreCategory = {
    name: "Profit Metrics",
    score: npPts + nrPts + pmPts,
    maxScore: 35,
    factors: [
      f(npPts, 15, "Net Profit (post-tax)", fmtGbp(np)),
      f(nrPts, 12, "Net ROI", fmtPct(nr)),
      f(pmPts, 8, "Profit Margin (vs ARV)", fmtPct(pm)),
    ],
  }

  // ── Category 2 — Deal Structure (25) ──
  const rule70 = input.rule70Passes
  let rulePts = 0
  let ruleValue = "Not assessed"
  if (rule70 === true) {
    rulePts = 10
    ruleValue = "Passes 70% rule"
  } else if (rule70 === false) {
    rulePts = 0
    ruleValue = "Fails 70% rule"
  }

  let pvm = 0
  let pvmValue = "No comparables"
  if (input.avgSoldPriceArea && input.avgSoldPriceArea > 0) {
    const diff = (input.purchasePrice - input.avgSoldPriceArea) / input.avgSoldPriceArea
    if (diff <= -0.2) pvm = 8
    else if (diff <= -0.1) pvm = 5
    else if (diff < 0) pvm = 2
    pvmValue = `${fmtPct(diff * 100, 1)} vs area avg`
  }

  const ac = input.arvCompsCount ?? 0
  let acPts = 0
  if (ac >= 5) acPts = 7
  else if (ac >= 3) acPts = 5
  else if (ac >= 1) acPts = 2
  const acValue = `${ac} ARV comparable${ac === 1 ? "" : "s"}`

  const cat2: ScoreCategory = {
    name: "Deal Structure",
    score: rulePts + pvm + acPts,
    maxScore: 25,
    factors: [
      f(rulePts, 10, "70% Rule Compliance", ruleValue),
      f(pvm, 8, "Purchase vs Market", pvmValue),
      f(acPts, 7, "ARV Confidence", acValue),
    ],
  }

  // ── Category 3 — Risk Factors (25) ──
  const months = input.flipMonths ?? 0
  let timePts = 0
  if (months <= 4) timePts = 8
  else if (months <= 6) timePts = 6
  else if (months <= 9) timePts = 3

  const contPct = input.contingencyPct ?? 0
  let contPts = 0
  if (contPct >= 20) contPts = 8
  else if (contPct >= 15) contPts = 6
  else if (contPct >= 10) contPts = 3

  // Bridging exit — based on totalCost / ARV
  const tcvr = input.totalCostVsArvPct ?? 0
  let exitPts = 0
  let exitValue = "Not calculable"
  if (tcvr > 0) {
    if (tcvr <= 80) exitPts = 9
    else if (tcvr <= 90) exitPts = 4
    else exitPts = 0
    exitValue = `Total cost ${fmtPct(tcvr, 1)} of ARV`
  }

  const cat3: ScoreCategory = {
    name: "Risk Factors",
    score: timePts + contPts + exitPts,
    maxScore: 25,
    factors: [
      f(timePts, 8, "Timeline Risk", `${months} months`),
      f(contPts, 8, "Refurb Contingency", fmtPct(contPct, 0)),
      f(exitPts, 9, "Bridging Exit Margin", exitValue),
    ],
  }

  // ── Category 4 — Market Conditions (15) ──
  const growth = input.flipAreaPriceGrowth ?? input.areaPriceGrowth5yr ?? 0
  const growthPts = tierScore(growth, [
    [5, 8], [3, 5], [1, 2],
  ])

  const sold = input.flipSoldComps ?? input.soldComparablesCount ?? 0
  let absPts = 0
  if (sold >= 10) absPts = 7
  else if (sold >= 5) absPts = 4
  else if (sold >= 1) absPts = 1

  const cat4: ScoreCategory = {
    name: "Market Conditions",
    score: growthPts + absPts,
    maxScore: 15,
    factors: [
      f(growthPts, 8, "Area Price Trend", `${fmtPct(growth, 1)} pa`),
      f(absPts, 7, "Absorption Rate", `${sold} recent sales`),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  const rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label, colour } = bandFromTotal(total)

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── SA / R2SA scorer ─────────────────────────────────────────────────

export function scoreSa(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Financial Returns (30) ──
  const np = input.monthlyNetProfit ?? input.monthlyCashflow
  let npPts = 0
  if (np >= 800) npPts = 15
  else if (np >= 500) npPts = 12
  else if (np >= 300) npPts = 8
  else if (np >= 100) npPts = 4
  else if (np >= 0) npPts = 1

  const rcr = input.revenueToCostsRatio ?? 0
  let rcrPts = 0
  if (rcr >= 2) rcrPts = 10
  else if (rcr >= 1.5) rcrPts = 7
  else if (rcr >= 1.2) rcrPts = 4
  else if (rcr >= 1) rcrPts = 1

  let gyPts = 3
  let gyValue = "N/A (rent-to-SA)"
  if (input.ownershipType === "own") {
    const gy = input.grossYield
    if (gy >= 12) gyPts = 5
    else if (gy >= 8) gyPts = 3
    else if (gy >= 5) gyPts = 1
    else gyPts = 0
    gyValue = fmtPct(gy)
  }

  const cat1: ScoreCategory = {
    name: "Financial Returns",
    score: npPts + rcrPts + gyPts,
    maxScore: 30,
    factors: [
      f(npPts, 15, "Monthly Net Profit", fmtGbp(np)),
      f(rcrPts, 10, "Revenue : Costs Ratio", `${rcr.toFixed(2)}×`),
      f(gyPts, 5, "Gross Yield (if owned)", gyValue),
    ],
  }

  // ── Category 2 — Market Demand (30) ──
  const occAvg = input.airroiOccupancyAvg ?? 0
  let occPts = 0
  let occValue = "No Airroi data"
  if (occAvg > 0) {
    if (occAvg >= 75) occPts = 15
    else if (occAvg >= 65) occPts = 11
    else if (occAvg >= 55) occPts = 6
    else if (occAvg >= 45) occPts = 2
    occValue = `Area avg ${fmtPct(occAvg, 0)}`
  }

  let ratePts = 0
  let rateValue = "No market rate"
  if (input.userNightlyRate && input.airroiNightlyRate && input.airroiNightlyRate > 0) {
    const ratio = input.userNightlyRate / input.airroiNightlyRate
    if (ratio <= 1.0) ratePts = 10
    else if (ratio <= 1.15) ratePts = 7
    else if (ratio <= 1.3) ratePts = 3
    else ratePts = 0
    rateValue = `User ${fmtGbp(input.userNightlyRate)}/nt vs market ${fmtGbp(input.airroiNightlyRate)} (${fmtPct((ratio - 1) * 100, 0)})`
  }

  const listings = input.activeListingsArea ?? 0
  let listPts = 0
  let listValue = "No data"
  if (listings > 0) {
    if (listings < 100) listPts = 5
    else if (listings < 300) listPts = 3
    else if (listings < 700) listPts = 1
    listValue = `${listings} active listings`
  }

  const cat2: ScoreCategory = {
    name: "Market Demand",
    score: occPts + ratePts + listPts,
    maxScore: 30,
    factors: [
      f(occPts, 15, "Airroi Area Occupancy", occValue),
      f(ratePts, 10, "User Rate vs Market", rateValue),
      f(listPts, 5, "Active Listings in Area", listValue),
    ],
  }

  // ── Category 3 — Risk Factors (25) ──
  let occRiskPts = 0
  let occRiskValue = "No comparison available"
  if (
    typeof input.userOccupancyRate === "number" &&
    typeof input.airroiOccupancyAvg === "number" &&
    input.airroiOccupancyAvg > 0
  ) {
    const diff = input.userOccupancyRate - input.airroiOccupancyAvg
    if (diff <= 0) occRiskPts = 10
    else if (diff <= 10) occRiskPts = 6
    else if (diff <= 20) occRiskPts = 2
    else occRiskPts = 0
    occRiskValue = `User ${fmtPct(input.userOccupancyRate, 0)} vs market ${fmtPct(input.airroiOccupancyAvg, 0)}`
  }

  let saA4Pts = 8
  let saA4Value = "No SA restrictions known"
  switch (input.saArticle4Risk) {
    case "none":
      saA4Pts = 8
      saA4Value = "No SA restrictions known"
      break
    case "some":
      saA4Pts = 3
      saA4Value = "Some short-let restrictions"
      break
    case "active":
      saA4Pts = 0
      saA4Value = "Known SA A4 / 90-night rule"
      break
  }

  const be = input.breakEvenOccupancy ?? 0
  let bePts = 0
  let beValue = "Not calculated"
  if (be > 0) {
    if (be < 40) bePts = 7
    else if (be < 55) bePts = 5
    else if (be < 65) bePts = 2
    else bePts = 0
    beValue = `${fmtPct(be, 0)} break-even`
  }

  const cat3: ScoreCategory = {
    name: "Risk Factors",
    score: occRiskPts + saA4Pts + bePts,
    maxScore: 25,
    factors: [
      f(occRiskPts, 10, "Occupancy Assumption Risk", occRiskValue),
      f(saA4Pts, 8, "Article 4 / Short-Let Rules", saA4Value),
      f(bePts, 7, "Break-Even Occupancy", beValue),
    ],
  }

  // ── Category 4 — Setup & Structure (15) ──
  let ownPts = 0
  let ownValue = "Ownership not specified"
  switch (input.ownershipType) {
    case "own":
      ownPts = 5
      ownValue = "Own property"
      break
    case "rent-to-sa":
      ownPts = 3
      ownValue = "Rent-to-SA with consent"
      break
    case "rent-to-sa-no-consent":
      ownPts = 0
      ownValue = "Rent-to-SA — consent unconfirmed"
      criticalFlags.push({
        type: "rent_to_sa_no_consent",
        message: "⚠ Landlord Consent Not Confirmed",
        impact:
          "Operating SA without explicit landlord consent breaches most ASTs and may be illegal. Get written permission before proceeding.",
      })
      break
  }

  const pf = input.platformFeePct ?? 0
  let pfPts = 0
  if (pf < 15) pfPts = 5
  else if (pf <= 20) pfPts = 3
  else pfPts = 1

  const pb = input.capitalPaybackMonths ?? 0
  let pbPts = 0
  let pbValue = "Not calculable"
  if (pb > 0) {
    if (pb < 12) pbPts = 5
    else if (pb < 24) pbPts = 3
    else if (pb < 36) pbPts = 1
    pbValue = `${pb.toFixed(1)} months`
  }

  const cat4: ScoreCategory = {
    name: "Setup & Structure",
    score: ownPts + pfPts + pbPts,
    maxScore: 15,
    factors: [
      f(ownPts, 5, "Ownership Type", ownValue),
      f(pfPts, 5, "Platform Fee Efficiency", `${fmtPct(pf, 0)} of revenue`),
      f(pbPts, 5, "Capital Payback", pbValue),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  const rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label, colour } = bandFromTotal(total)

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── Development scorer ───────────────────────────────────────────────

export function scoreDevelopment(input: ScoringInput): ScoreResult {
  const warnings: string[] = []
  const criticalFlags: CriticalFlag[] = []
  const f = (s: number, max: number, name: string, value: string, note?: string): ScoreFactor =>
    ({ name, score: s, maxScore: max, value, note })

  // ── Category 1 — Viability Metrics (35) ──
  const pog = input.profitOnGdv ?? 0
  let pogPts = 0
  if (pog >= 25) pogPts = 15
  else if (pog >= 20) pogPts = 12
  else if (pog >= 15) pogPts = 7
  else if (pog >= 10) pogPts = 3

  const poc = input.profitOnCost ?? 0
  let pocPts = 0
  if (poc >= 30) pocPts = 12
  else if (poc >= 25) pocPts = 9
  else if (poc >= 18) pocPts = 5

  const irr = input.irr ?? 0
  let irrPts = 0
  if (irr >= 25) irrPts = 8
  else if (irr >= 18) irrPts = 6
  else if (irr >= 12) irrPts = 3

  const cat1: ScoreCategory = {
    name: "Viability Metrics",
    score: pogPts + pocPts + irrPts,
    maxScore: 35,
    factors: [
      f(pogPts, 15, "Profit on GDV", fmtPct(pog)),
      f(pocPts, 12, "Profit on Cost", fmtPct(poc)),
      f(irrPts, 8, "IRR", fmtPct(irr)),
    ],
  }

  // ── Category 2 — Land & Market (25) ──
  const lvr = input.landVsRlvPct ?? 0
  let lvrPts = 0
  let lvrValue = "RLV not calculable"
  if (lvr > 0) {
    if (lvr <= 80) lvrPts = 12
    else if (lvr <= 95) lvrPts = 8
    else if (lvr <= 105) lvrPts = 4
    else lvrPts = 0
    lvrValue = `Land at ${fmtPct(lvr, 0)} of RLV`
  }

  const gc = input.gdvCompsCount ?? 0
  let gcPts = 0
  if (gc >= 5) gcPts = 8
  else if (gc >= 3) gcPts = 5
  else if (gc >= 1) gcPts = 2
  const gcValue = `${gc} new-build comp${gc === 1 ? "" : "s"}`

  let absPts = 0
  let absValue = "Market activity unknown"
  switch (input.absorptionMarket) {
    case "active":
      absPts = 5
      absValue = "Active new-build market"
      break
    case "moderate":
      absPts = 3
      absValue = "Moderate market"
      break
    case "slow":
      absPts = 0
      absValue = "Slow market"
      break
  }

  const cat2: ScoreCategory = {
    name: "Land & Market",
    score: lvrPts + gcPts + absPts,
    maxScore: 25,
    factors: [
      f(lvrPts, 12, "Land Price vs RLV", lvrValue),
      f(gcPts, 8, "GDV per m² Backing", gcValue),
      f(absPts, 5, "Absorption Rate", absValue),
    ],
  }

  // ── Category 3 — Lender Metrics (25) ──
  const ltgdv = input.ltgdv ?? 0
  let ltgdvPts = 0
  if (ltgdv <= 55) ltgdvPts = 12
  else if (ltgdv <= 60) ltgdvPts = 9
  else if (ltgdv <= 65) ltgdvPts = 5
  else if (ltgdv <= 70) ltgdvPts = 1

  const ltc = input.ltc ?? 0
  let ltcPts = 0
  if (ltc <= 60) ltcPts = 8
  else if (ltc <= 65) ltcPts = 6
  else if (ltc <= 70) ltcPts = 3

  const roe = input.roe ?? 0
  let roePts = 0
  if (roe >= 40) roePts = 5
  else if (roe >= 25) roePts = 3
  else if (roe >= 15) roePts = 1

  const cat3: ScoreCategory = {
    name: "Lender Metrics",
    score: ltgdvPts + ltcPts + roePts,
    maxScore: 25,
    factors: [
      f(ltgdvPts, 12, "LTGDV", fmtPct(ltgdv)),
      f(ltcPts, 8, "LTC", fmtPct(ltc)),
      f(roePts, 5, "Return on Equity", fmtPct(roe)),
    ],
  }

  // ── Category 4 — Risk Factors (15) ──
  let planPts = 0
  let planValue = "Planning status unknown"
  switch (input.planningStatus) {
    case "full-planning":
      planPts = 8
      planValue = "Full permission granted"
      break
    case "outline":
      planPts = 6
      planValue = "Outline permission"
      break
    case "pre-application":
      planPts = 3
      planValue = "Pre-application positive"
      break
    case "permitted-development":
      planPts = 6
      planValue = "Permitted development"
      break
    case "no-planning":
      planPts = input.devSiteType === "greenfield" ? 0 : 2
      planValue = `No planning · ${input.devSiteType ?? "site type unknown"}`
      break
    case "lapsed":
      planPts = 1
      planValue = "Lapsed permission"
      break
  }

  let consPts = 0
  let consValue = "Construction type not specified"
  switch (input.constructionType) {
    case "conversion":
      consPts = 7
      consValue = "Conversion (low risk)"
      break
    case "new-build-traditional":
      consPts = 5
      consValue = "New-build masonry"
      break
    case "new-build-timber-frame":
      consPts = 4
      consValue = "New-build timber frame"
      break
    case "new-build-modular":
      consPts = 4
      consValue = "New-build modular"
      break
    case "demolition-and-build":
      consPts = 2
      consValue = "Demolish & rebuild"
      break
    case "refurbishment":
      consPts = 7
      consValue = "Refurbishment"
      break
    case "extension":
      consPts = 6
      consValue = "Extension"
      break
  }

  const cat4: ScoreCategory = {
    name: "Risk Factors",
    score: planPts + consPts,
    maxScore: 15,
    factors: [
      f(planPts, 8, "Planning Status", planValue),
      f(consPts, 7, "Construction Risk", consValue),
    ],
  }

  const categories = [cat1, cat2, cat3, cat4]
  const rawTotal = sumCategories(categories)
  const adjustments: ScoreAdjustment[] = []
  const total = applyHardCaps(rawTotal, input, warnings, criticalFlags, adjustments)
  const { label, colour } = bandFromTotal(total)

  return { total, label, colour, categories, warnings, criticalFlags, adjustments }
}

// ── Public entry point ───────────────────────────────────────────────

export function scoreDeal(input: ScoringInput): ScoreResult {
  const result = scoreByStrategy(input)
  // P1-11: an assumed ARV is flagged, not capped — the score is unchanged.
  if ((input.strategy === "brr" || input.strategy === "flip") && input.arvAssumed) {
    result.criticalFlags.push({
      type: "arv_assumed",
      message: ARV_ASSUMED_FLAG,
      impact:
        "No ARV from comparables or your own figure was given, so the value after works is an assumption. Profit, refinance and this score depend on it — add sold comparables or a valuation.",
    })
  }
  return result
}

function scoreByStrategy(input: ScoringInput): ScoreResult {
  switch (input.strategy) {
    case "btl":
      return scoreBtl(input)
    case "hmo":
      return scoreHmo(input)
    case "brr":
      return scoreBrrrr(input)
    case "flip":
      return scoreFlip(input)
    case "r2sa":
      return scoreSa(input)
    case "development":
      return scoreDevelopment(input)
    default:
      return {
        total: 0,
        label: "Not Implemented",
        colour: "red",
        categories: [],
        warnings: [`Scorer for strategy "${input.strategy}" not yet implemented`],
        criticalFlags: [],
      }
  }
}
