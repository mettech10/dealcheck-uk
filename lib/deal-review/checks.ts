/**
 * Deal review — fixed checks, done in code (no AI).
 *
 * One checklist per strategy (BTL, HMO, BRRRR, Flip, SA / rent-to-SA,
 * Development). Every check reads the engine's results and the user's
 * inputs, redoes the sum where there is one, and marks the item:
 *
 *   pass     the figure adds up / meets the target
 *   fail     it doesn't add up, misses the target, or needs a second look
 *   missing  the figure isn't there
 *   assumed  the figure is there but has no evidence behind it
 *   check    Metalyzi can't know this; the user has to check it
 *
 * The AI write-up (lib/deal-review/prompt.ts) reads these results; it never
 * does the maths itself. Nothing here estimates a figure: every value is
 * either an input, an engine result or a sum of them.
 *
 * Pure module: no React, no browser or server APIs.
 */

import { calculateInvestmentSDLT, formatCurrency, sdltOptionsFrom } from "@/lib/calculations"
import type { BackendResults, CalculationResults, InvestmentType, PropertyFormData } from "@/lib/types"

export type ReviewStatus = "pass" | "fail" | "missing" | "assumed" | "check"
export type ReviewGroup = "targets" | "sums" | "evidence" | "inputs" | "you-check"

export interface ReviewItem {
  id: string
  group: ReviewGroup
  label: string
  status: ReviewStatus
  /** One plain sentence: what was found, with the figures. */
  detail: string
}

export interface DealReview {
  strategy: InvestmentType
  items: ReviewItem[]
  counts: Record<ReviewStatus, number>
}

/** Evidence the results page fetched itself (not part of the backend payload). */
export interface ReviewEvidence {
  /** HMO room rents (SpareRoom). */
  roomRents?: { monthlyRent: number; source: string }[]
  /** Sold prices behind the Market Comparables sold tab (Rightmove sold or Land Registry). */
  soldPrices?: { price: number; source: string }[]
  /** The average those sales give, as the House Valuation card shows it. */
  soldAverage?: number | null
  /** Whole-property asking rents behind the Market Comparables rental tab. */
  wholeRents?: { monthlyRent: number; source: string }[]
}

const sourceName = (list: { source: string }[]) => list.find((x) => x.source)?.source || ""

/** Targets every strategy is judged against. */
export const REVIEW_TARGETS = {
  /** Annual profit ÷ money invested, %. */
  roiPct: 20,
  /** Price below market value, %. */
  belowMarketPct: 20,
  /** Development profit on GDV, %. */
  devProfitOnGdvPct: 20,
  /** Rent more than this % above the local median is flagged. */
  rentAboveMedianPct: 20,
} as const

export const GROUP_LABELS: Record<ReviewGroup, string> = {
  targets: "Targets",
  sums: "Sums",
  evidence: "Evidence",
  inputs: "Inputs",
  "you-check": "You need to check",
}

// ── helpers ──────────────────────────────────────────────────────────────

const gbp = (n: number) => {
  const r = Math.round(n)
  return r < 0 ? `−${formatCurrency(Math.abs(r))}` : formatCurrency(r)
}
const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol

export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (v.length === 0) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

const isRental = (s: InvestmentType) => s === "btl" || s === "hmo" || s === "brr"
const isRentToSa = (d: PropertyFormData) =>
  d.investmentType === "r2sa" && d.saOwnershipType === "rent-to-sa"

/** Market value of the property as it stands, with where it came from. */
export function marketValueOf(
  backend: BackendResults | null | undefined,
  ev: ReviewEvidence = {},
): { value: number; source: string; evidenced: boolean } | null {
  const hv = backend?.house_valuation
  if (hv && hv.estimate > 0) {
    const conf = (hv.confidence || "").toLowerCase()
    return {
      value: hv.estimate,
      source: hv.source ? `${hv.source} valuation` : "valuation estimate",
      evidenced: conf === "high" || conf === "medium",
    }
  }
  const sold = (backend?.sold_comparables ?? []).map((c) => c.price)
  const m = median(sold)
  if (m && sold.length >= 3) {
    return { value: m, source: `median of ${sold.length} sold comparables`, evidenced: true }
  }
  // Same order as the page's House Valuation: its own sold comparables next.
  const pagePrices = (ev.soldPrices ?? []).map((c) => c.price).filter((p) => p > 0)
  if (pagePrices.length >= 3) {
    const avg = ev.soldAverage && ev.soldAverage > 0 ? ev.soldAverage : null
    const from = sourceName(ev.soldPrices ?? [])
    const of = `${pagePrices.length} ${from ? `${from} ` : ""}prices nearby`
    return avg
      ? { value: avg, source: `average of ${of}`, evidenced: true }
      : { value: median(pagePrices)!, source: `median of ${of}`, evidenced: true }
  }
  const pb = backend?.postcode_benchmark
  if (pb?.median_sold_price && pb.median_sold_price > 0) {
    return {
      value: pb.median_sold_price,
      source: `${pb.postcode_district} median sold price`,
      evidenced: false,
    }
  }
  return null
}

/** Local whole-property rent median, with its source. */
export function localRentOf(
  backend: BackendResults | null | undefined,
  ev: ReviewEvidence = {},
): { value: number; source: string } | null {
  const comps = (backend?.rent_comparables ?? []).map((c) => c.monthly_rent)
  const m = median(comps)
  if (m && comps.length >= 3) {
    return { value: m, source: `median of ${comps.length} rental comparables` }
  }
  const page = (ev.wholeRents ?? []).map((c) => c.monthlyRent).filter((n) => n > 0)
  const pm = median(page)
  if (pm && page.length >= 3) {
    return { value: pm, source: `median of ${page.length} local rental listings` }
  }
  const pb = backend?.postcode_benchmark
  if (pb?.median_monthly_rent && pb.median_monthly_rent > 0) {
    return { value: pb.median_monthly_rent, source: `${pb.postcode_district} median rent` }
  }
  return null
}

/** Annual profit ÷ money invested, the way the engine works it out. */
function roiOf(data: PropertyFormData, r: CalculationResults): {
  value: number | null
  workings: string
  allMoneyOut?: boolean
} {
  if (data.investmentType === "flip") {
    const profit = r.flipNetProfit
    const capital = r.flipTotalCapitalInvested ?? r.totalCapitalRequired
    if (profit === undefined || !(capital > 0)) return { value: null, workings: "" }
    return {
      value: (profit / capital) * 100,
      workings: `${gbp(profit)} profit before tax ÷ ${gbp(capital)} invested`,
    }
  }
  const capital = r.totalCapitalRequired
  if (data.investmentType === "brr" && capital <= 0) {
    return { value: null, workings: "All money out at refinance", allMoneyOut: true }
  }
  if (!(capital > 0)) return { value: null, workings: "" }
  return {
    value: (r.annualCashFlow / capital) * 100,
    workings: `${gbp(r.annualCashFlow)} a year ÷ ${gbp(capital)} ${
      data.investmentType === "brr" ? "left in" : "invested"
    }`,
  }
}

// ── item builders ────────────────────────────────────────────────────────

function targetItems(data: PropertyFormData, r: CalculationResults, b: BackendResults | null | undefined, ev: ReviewEvidence): ReviewItem[] {
  const out: ReviewItem[] = []

  if (data.investmentType === "development") {
    const dev = r.development
    const p = dev?.profitOnGDV
    out.push(
      p === undefined || !Number.isFinite(p)
        ? { id: "target.dev-profit", group: "targets", label: `Profit on GDV at least ${REVIEW_TARGETS.devProfitOnGdvPct}%`, status: "missing", detail: "No profit on GDV was worked out for this scheme." }
        : {
            id: "target.dev-profit",
            group: "targets",
            label: `Profit on GDV at least ${REVIEW_TARGETS.devProfitOnGdvPct}%`,
            status: p >= REVIEW_TARGETS.devProfitOnGdvPct ? "pass" : "fail",
            detail: `Profit on GDV is ${pct(p)}, against a target of ${REVIEW_TARGETS.devProfitOnGdvPct}%.`,
          },
    )
    return out
  }

  // ROI
  const roi = roiOf(data, r)
  const roiLabel = `Return on money invested at least ${REVIEW_TARGETS.roiPct}%`
  if (roi.allMoneyOut) {
    out.push({ id: "target.roi", group: "targets", label: roiLabel, status: "pass", detail: "All the money comes out at refinance, so any profit is a return on nothing left in." })
  } else if (roi.value === null) {
    out.push({ id: "target.roi", group: "targets", label: roiLabel, status: "missing", detail: "There's no money invested to work a return on." })
  } else {
    out.push({
      id: "target.roi",
      group: "targets",
      label: roiLabel,
      status: roi.value >= REVIEW_TARGETS.roiPct ? "pass" : "fail",
      detail: `${pct(roi.value)} (${roi.workings}), against a target of ${REVIEW_TARGETS.roiPct}%.`,
    })
  }

  // Below market value — not for rent-to-SA (nothing is bought)
  if (!isRentToSa(data)) {
    const mv = marketValueOf(b, ev)
    const bmvLabel = `Bought at least ${REVIEW_TARGETS.belowMarketPct}% below market value`
    if (!mv || !(data.purchasePrice > 0)) {
      out.push({ id: "target.bmv", group: "targets", label: bmvLabel, status: "missing", detail: "No market value was found for this property, so the discount can't be worked out." })
    } else {
      const below = ((mv.value - data.purchasePrice) / mv.value) * 100
      const meets = below >= REVIEW_TARGETS.belowMarketPct
      const where = below >= 0 ? `${pct(below)} below` : `${pct(-below)} above`
      out.push({
        id: "target.bmv",
        group: "targets",
        label: bmvLabel,
        status: !meets ? "fail" : mv.evidenced ? "pass" : "assumed",
        detail: `${gbp(data.purchasePrice)} is ${where} a market value of ${gbp(mv.value)} (${mv.source}).${
          meets && !mv.evidenced ? " That value is a broad estimate, not sold prices for this property." : ""
        }`,
      })
    }
  }
  return out
}

function sumItems(data: PropertyFormData, r: CalculationResults): ReviewItem[] {
  const out: ReviewItem[] = []
  const s = data.investmentType

  // SDLT (or LBTT / LTT), worked out again from the price and buyer type.
  if (data.purchasePrice > 0 && !isRentToSa(data)) {
    const again = calculateInvestmentSDLT(data.purchasePrice, data.buyerType, data.sdltRateType, sdltOptionsFrom(data)).total
    const name = r.sdltTaxName ?? "SDLT"
    out.push({
      id: "sum.sdlt",
      group: "sums",
      label: `${name} worked out again`,
      status: near(again, r.sdltAmount, 1) ? "pass" : "fail",
      detail: near(again, r.sdltAmount, 1)
        ? `${gbp(r.sdltAmount)} on ${gbp(data.purchasePrice)} matches.`
        : `The page shows ${gbp(r.sdltAmount)}, but ${gbp(data.purchasePrice)} works out at ${gbp(again)}.`,
    })
  }

  if (isRental(s) || s === "r2sa") {
    const again = r.monthlyIncome - r.monthlyExpenses
    out.push({
      id: "sum.cashflow",
      group: "sums",
      label: "Monthly cash flow adds up",
      status: near(again, r.monthlyCashFlow, 1) ? "pass" : "fail",
      detail: near(again, r.monthlyCashFlow, 1)
        ? `${gbp(r.monthlyIncome)} income − ${gbp(r.monthlyExpenses)} costs and mortgage = ${gbp(r.monthlyCashFlow)}.`
        : `${gbp(r.monthlyIncome)} − ${gbp(r.monthlyExpenses)} is ${gbp(again)}, but the page shows ${gbp(r.monthlyCashFlow)}.`,
    })
    if (r.totalCapitalRequired > 0) {
      const coc = (r.annualCashFlow / r.totalCapitalRequired) * 100
      out.push({
        id: "sum.roi",
        group: "sums",
        label: "Cash-on-cash return adds up",
        status: near(coc, r.cashOnCashReturn, 0.1) ? "pass" : "fail",
        detail: near(coc, r.cashOnCashReturn, 0.1)
          ? `${gbp(r.annualCashFlow)} ÷ ${gbp(r.totalCapitalRequired)} = ${pct(coc)}.`
          : `${gbp(r.annualCashFlow)} ÷ ${gbp(r.totalCapitalRequired)} is ${pct(coc)}, but the page shows ${pct(r.cashOnCashReturn)}.`,
      })
    }
  }

  if (isRental(s) && data.purchasePrice > 0) {
    const rent = s === "hmo" && (r.hmoContractRentMonthly ?? 0) > 0 ? r.hmoContractRentMonthly! : data.monthlyRent
    const gy = ((rent * 12) / data.purchasePrice) * 100
    out.push({
      id: "sum.yield",
      group: "sums",
      label: "Gross yield adds up",
      status: near(gy, r.grossYield, 0.1) ? "pass" : "fail",
      detail: near(gy, r.grossYield, 0.1)
        ? `${gbp(rent)} × 12 ÷ ${gbp(data.purchasePrice)} = ${pct(gy)}.`
        : `${gbp(rent)} × 12 ÷ ${gbp(data.purchasePrice)} is ${pct(gy)}, but the page shows ${pct(r.grossYield)}.`,
    })
  }

  if (s === "brr" && r.brrrrTotalCashInvested !== undefined && r.brrrrCapitalReturned !== undefined && r.moneyLeftInDeal !== undefined) {
    const again = r.brrrrTotalCashInvested - r.brrrrCapitalReturned
    out.push({
      id: "sum.money-left-in",
      group: "sums",
      label: "Money left in adds up",
      status: near(again, r.moneyLeftInDeal, 1) ? "pass" : "fail",
      detail: near(again, r.moneyLeftInDeal, 1)
        ? `${gbp(r.brrrrTotalCashInvested)} invested − ${gbp(r.brrrrCapitalReturned)} back at refinance = ${gbp(r.moneyLeftInDeal)}.`
        : `${gbp(r.brrrrTotalCashInvested)} − ${gbp(r.brrrrCapitalReturned)} is ${gbp(again)}, but the page shows ${gbp(r.moneyLeftInDeal)}.`,
    })
  }

  if (s === "flip" && r.flipPreTaxProfit !== undefined && data.arv) {
    const parts = [r.flipAcquisitionCost, r.flipRefurbTotal, r.flipHoldingCostsTotal, r.flipFinanceTotal, r.flipExitCostsTotal]
    if (parts.every((p) => p !== undefined)) {
      const again = data.arv - parts.reduce((a, p) => a + (p ?? 0), 0)
      out.push({
        id: "sum.flip-profit",
        group: "sums",
        label: "Profit before tax adds up",
        status: near(again, r.flipPreTaxProfit, 1) ? "pass" : "fail",
        detail: near(again, r.flipPreTaxProfit, 1)
          ? `${gbp(data.arv)} sale − purchase, refurb, holding, finance and selling costs = ${gbp(r.flipPreTaxProfit)}.`
          : `The costs come off ${gbp(data.arv)} to ${gbp(again)}, but the page shows ${gbp(r.flipPreTaxProfit)}.`,
      })
    }
  }
  return out
}

function evidenceItems(data: PropertyFormData, r: CalculationResults, b: BackendResults | null | undefined, ev: ReviewEvidence): ReviewItem[] {
  const out: ReviewItem[] = []
  const s = data.investmentType
  const flag = REVIEW_TARGETS.rentAboveMedianPct

  // Whole-property rent against the local median (BTL, and BRRRR let as a BTL).
  if (s === "btl" || (s === "brr" && (data.brrrExitStrategy ?? "btl") === "btl")) {
    const local = localRentOf(b, ev)
    if (!local) {
      out.push({ id: "evidence.rent", group: "evidence", label: "Rent against local rents", status: "missing", detail: "No local rent evidence was found for this postcode." })
    } else if (data.monthlyRent > 0) {
      const over = ((data.monthlyRent - local.value) / local.value) * 100
      out.push({
        id: "evidence.rent",
        group: "evidence",
        label: "Rent against local rents",
        status: over >= flag ? "fail" : "pass",
        detail:
          over >= flag
            ? `${gbp(data.monthlyRent)} is ${pct(over)} above the ${local.source} of ${gbp(local.value)}. Check it with local letting agents.`
            : `${gbp(data.monthlyRent)} against the ${local.source} of ${gbp(local.value)}.`,
      })
    }
  }

  // HMO room rate against room rents for the area.
  if (s === "hmo") {
    const rents = (ev.roomRents ?? []).map((x) => x.monthlyRent)
    const m = median(rents)
    const rate = r.hmoAvgRoomRate ?? data.avgRoomRate ?? 0
    if (!m || rents.length < 3) {
      out.push({ id: "evidence.room-rent", group: "evidence", label: "Room rent against local room rents", status: "missing", detail: "Not enough local room listings to compare the room rent with." })
    } else if (rate > 0) {
      const over = ((rate - m) / m) * 100
      const source = ev.roomRents?.[0]?.source ?? "local"
      out.push({
        id: "evidence.room-rent",
        group: "evidence",
        label: "Room rent against local room rents",
        status: over >= flag ? "fail" : "pass",
        detail:
          over >= flag
            ? `${gbp(rate)} a room is ${pct(over)} above the median of ${rents.length} ${source} rooms, ${gbp(m)}.`
            : `${gbp(rate)} a room against the median of ${rents.length} ${source} rooms, ${gbp(m)}.`,
      })
    }
  }

  // End value (GDV) for BRRRR and flips.
  if (s === "brr" || s === "flip") {
    const basis = data.arvBasis
    out.push(
      !(data.arv && data.arv > 0)
        ? { id: "evidence.gdv", group: "evidence", label: "End value (GDV) has evidence", status: "missing", detail: "No end value was entered, so the refinance or sale can't be judged." }
        : {
            id: "evidence.gdv",
            group: "evidence",
            label: "End value (GDV) has evidence",
            status: basis === "comparables" || basis === "surveyor" || basis === "agent" ? "pass" : "assumed",
            detail:
              basis === "comparables" || basis === "surveyor" || basis === "agent"
                ? `${gbp(data.arv)}, from ${basis === "comparables" ? "sold comparables" : basis === "surveyor" ? "a surveyor" : "an agent"}.`
                : `${gbp(data.arv)} was entered without a source. Back it with sold prices for finished properties nearby.`,
          },
    )
  }

  // Sold comparables behind the price.
  if (!isRentToSa(data) && s !== "development") {
    // Whichever source the page used: the backend's list or its own sold tab.
    const n = Math.max(b?.sold_comparables?.length ?? 0, (ev.soldPrices ?? []).filter((c) => c.price > 0).length)
    out.push({
      id: "evidence.sold-comps",
      group: "evidence",
      label: "Sold comparables",
      status: n >= 3 ? "pass" : "missing",
      detail: n >= 3 ? `${n} sold comparables found.` : n > 0 ? `Only ${n} sold comparable${n === 1 ? "" : "s"} found.` : "No sold comparables found.",
    })
  }

  // Article 4 for HMOs.
  if (s === "hmo") {
    const a4 = b?.article_4
    out.push(
      a4?.is_article_4
        ? { id: "evidence.article4", group: "evidence", label: "Article 4", status: "fail", detail: "This is an Article 4 area: turning a house into a small HMO needs planning permission." }
        : a4 && a4.known !== false
          ? { id: "evidence.article4", group: "evidence", label: "Article 4", status: "pass", detail: "No Article 4 direction found for this address." }
          : { id: "evidence.article4", group: "evidence", label: "Article 4", status: "check", detail: "Article 4 status isn't known for this council. Ask the council's planning team." },
    )
  }
  return out
}

function inputItems(data: PropertyFormData): ReviewItem[] {
  const out: ReviewItem[] = []
  const s = data.investmentType
  const needsWork = data.condition === "cosmetic" || data.condition === "full-refurb" || data.condition === "structural"

  if (s !== "development" && !isRentToSa(data)) {
    if (needsWork && !(data.refurbishmentBudget > 0)) {
      out.push({ id: "input.refurb", group: "inputs", label: "Refurbishment cost", status: "missing", detail: `The condition is "${data.condition.replace("-", " ")}" but the refurb cost is £0.` })
    }
    if (!(data.surveyCosts > 0)) out.push({ id: "input.survey", group: "inputs", label: "Survey cost", status: "missing", detail: "No survey cost entered." })
    if (!(data.legalFees > 0)) out.push({ id: "input.legal", group: "inputs", label: "Legal fees", status: "missing", detail: "No legal fees entered." })
  }

  if ((s === "brr" || s === "flip") && data.refurbishmentBudget > 0) {
    const itemised = [
      data.refurbKitchen, data.refurbBathroom, data.refurbFlooring, data.refurbDecoration,
      data.refurbElectrical, data.refurbPlumbing, data.refurbExterior, data.refurbStructural,
    ].some((v) => (v ?? 0) > 0)
    out.push({
      id: "input.refurb-itemised",
      group: "inputs",
      label: "Refurb priced item by item",
      status: itemised ? "pass" : "assumed",
      detail: itemised ? "The refurb is broken down by item." : `${gbp(data.refurbishmentBudget)} was entered as one lump sum.`,
    })
    const cont = data.refurbContingencyPercent ?? 0
    out.push({
      id: "input.contingency",
      group: "inputs",
      label: "Contingency on the refurb",
      status: cont > 0 ? "pass" : "missing",
      detail: cont > 0 ? `${cont}% contingency included.` : "No contingency on the refurb.",
    })
  }

  if (isRental(s) && !(data.voidWeeks > 0) && !(s === "hmo" && (data.hmoRoomVoidWeeks ?? 0) > 0)) {
    out.push({ id: "input.voids", group: "inputs", label: "Allowance for empty periods", status: "assumed", detail: "No void weeks allowed: the rent assumes the property is never empty." })
  }

  if (s === "hmo") {
    const rooms = data.roomCount ?? 0
    if (rooms >= 5 && !((data.hmoLicenceCost ?? 0) > 0)) {
      out.push({ id: "input.licence", group: "inputs", label: "HMO licence cost", status: "missing", detail: `${rooms} rooms usually needs a mandatory HMO licence, but the licence cost is £0.` })
    }
    if (!(data.bills > 0)) {
      out.push({ id: "input.bills", group: "inputs", label: "Bills", status: "missing", detail: "Bills are £0. In most HMOs the landlord pays the bills." })
    }
  }

  if (s === "r2sa") {
    if (!((data.saCleaningCostPerStay ?? 0) > 0)) out.push({ id: "input.cleaning", group: "inputs", label: "Cleaning cost", status: "missing", detail: "No cleaning cost per stay entered." })
    if (!((data.saNightlyRate ?? 0) > 0) || !((data.saOccupancyRate ?? 0) > 0)) {
      out.push({ id: "input.nightly", group: "inputs", label: "Nightly rate and occupancy", status: "missing", detail: "The nightly rate or occupancy is missing." })
    }
  }

  if (data.purchaseType === "mortgage" && (s === "btl" || s === "hmo" || s === "r2sa") && !isRentToSa(data)) {
    if (data.interestRate < 1 || data.interestRate > 12) {
      out.push({ id: "input.rate", group: "inputs", label: "Mortgage rate", status: "assumed", detail: `${data.interestRate}% is outside the usual range for a buy-to-let mortgage.` })
    }
  }

  if (data.tenureType === "leasehold" && data.leaseYears !== undefined && data.leaseYears > 0 && data.leaseYears < 80) {
    out.push({ id: "input.lease", group: "inputs", label: "Lease length", status: "fail", detail: `${data.leaseYears} years left. Under 80 years, extending the lease costs more and many lenders won't lend.` })
  }
  return out
}

const YOU_CHECK: Record<InvestmentType, string[]> = {
  btl: [
    "View the property and confirm it can be let as it is.",
    "Check the rent with at least three local letting agents.",
    "Confirm the mortgage rate and loan size with a broker.",
  ],
  hmo: [
    "Ask the council about HMO licensing, Article 4 and the room size rules.",
    "Check room demand on SpareRoom for this street, with the date you looked.",
    "Price the conversion: fire doors, alarms, locks and shared areas.",
    "Pick one tenant type for the house, such as professionals or students.",
  ],
  brr: [
    "Get a builder's quote against the refurb figure.",
    "Confirm the refinance value, loan-to-value and rate with a broker.",
    "Check the end value with sold prices for finished properties nearby.",
  ],
  flip: [
    "Get a builder's quote against the refurb figure.",
    "Ask two selling agents what it would sell for once finished.",
    "Plan what you'll do if it doesn't sell in the time allowed.",
  ],
  r2sa: [
    "Check that planning, the lease, the mortgage and insurance allow short lets.",
    "Check the nightly rate and occupancy against live listings nearby, with the date.",
    "If renting from a landlord, get their consent to short lets in writing.",
  ],
  development: [
    "Confirm the planning position with the council.",
    "Get the build cost priced by a quantity surveyor or builder.",
    "Check the sale prices with local new-build sales.",
  ],
}

function youCheckItems(data: PropertyFormData): ReviewItem[] {
  return YOU_CHECK[data.investmentType].map((text, i) => ({
    id: `check.${data.investmentType}.${i}`,
    group: "you-check" as const,
    label: text,
    status: "check" as const,
    detail: "Metalyzi can't check this for you.",
  }))
}

// ── entry point ──────────────────────────────────────────────────────────

const ORDER: Record<ReviewStatus, number> = { fail: 0, missing: 1, assumed: 2, pass: 3, check: 4 }

export function reviewDeal(
  data: PropertyFormData,
  results: CalculationResults,
  backend?: BackendResults | null,
  evidence: ReviewEvidence = {},
): DealReview {
  const items = [
    ...targetItems(data, results, backend, evidence),
    ...sumItems(data, results),
    ...evidenceItems(data, results, backend, evidence),
    ...inputItems(data),
    ...youCheckItems(data),
  ]
  const counts: Record<ReviewStatus, number> = { pass: 0, fail: 0, missing: 0, assumed: 0, check: 0 }
  for (const it of items) counts[it.status]++
  return { strategy: data.investmentType, items, counts }
}

/** Items that need a look first: fails, then missing, then not evidenced. */
export function itemsToLookAt(review: DealReview): ReviewItem[] {
  return review.items
    .filter((i) => i.status === "fail" || i.status === "missing" || i.status === "assumed")
    .sort((a, b) => ORDER[a.status] - ORDER[b.status])
}

/** "9 checks passed · 3 to look at · 3 for you to check" */
export function reviewStatusLine(review: DealReview): string {
  const c = review.counts
  const look = c.fail + c.missing + c.assumed
  const parts = [`${c.pass} check${c.pass === 1 ? "" : "s"} passed`]
  if (look > 0) parts.push(`${look} to look at`)
  if (c.check > 0) parts.push(`${c.check} for you to check`)
  return parts.join(" · ")
}
