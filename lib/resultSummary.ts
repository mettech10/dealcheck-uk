/**
 * Result-page summary figures, built only from the engine's results and
 * the user's form inputs. Nothing here estimates or invents a value:
 * every line either reads a computed field or is derived arithmetically
 * from them, so what the page shows always reconciles.
 *
 *   buildHeadlineMetrics   — the 8 headline figures, investor order,
 *                            each with a one-line "how it's worked out"
 *   acquisitionBreakdown   — the costs that make up Total Acquisition,
 *                            adding up exactly to it
 *   financeRows            — mortgage, rate, payment, cash in, GDV
 *   dealSummaryText        — 2–3 plain sentences from the deal's own data
 *
 * Pure module: no React, no browser APIs.
 */

import { DEFAULT_SALE_COST_PCT } from "@/lib/projection"
import type { CalculationResults, PropertyFormData } from "./types"
import type { ScoreResult } from "./dealScoring"
import { formatCurrency, formatPercent, yieldAfterFinanceOf } from "./calculations"
import { SCORE_BANDS, scoreBand } from "./score-bands"

export interface StripMetric {
  label: string
  value: string
  /** One short line under the value: how the figure is worked out. */
  sub?: string
  /** false → destructive tint; true and undefined → plain ink */
  positive?: boolean
}

const gbp = (n: number) => formatCurrency(Math.round(n))

/** −£1,234 with a true minus sign; £1,234 otherwise. */
export function signedGbp(n: number): string {
  const r = Math.round(n)
  return r < 0 ? `−${formatCurrency(Math.abs(r))}` : formatCurrency(r)
}

const isRentalStrategy = (s: PropertyFormData["investmentType"]) =>
  s === "btl" || s === "hmo" || s === "brr"

/** Contract (pre-void) monthly rent the gross yield is worked out on. */
export function contractMonthlyRent(data: PropertyFormData, results: CalculationResults): number {
  if (data.investmentType === "hmo" && (results.hmoContractRentMonthly ?? 0) > 0) {
    return results.hmoContractRentMonthly!
  }
  return data.monthlyRent || 0
}

// ── 1. Headline metrics ────────────────────────────────────────────────

/**
 * Standard rental strategies (BTL, HMO, BRRRR) get the investor order:
 *
 *   Purchase Price · Monthly Rent · Gross Yield · Monthly Cash Flow
 *   Total Acquisition · SDLT · Yield After Finance · 5-Yr ROI
 *
 * Other strategies keep their own figures (handled by the caller).
 */
export function buildRentalHeadlineMetrics(
  data: PropertyFormData,
  results: CalculationResults,
): StripMetric[] {
  const price = data.purchasePrice
  const rent = contractMonthlyRent(data, results)
  const income = results.monthlyIncome
  const mortgage = results.monthlyMortgagePayment ?? 0
  const cashFlow = results.monthlyCashFlow
  // Whatever is left between income, mortgage and cash flow is the running
  // costs — derived so the three parts always add back to the cash flow.
  const otherCosts = Math.round(income - mortgage - cashFlow)
  const taxName = results.sdltTaxName ?? "SDLT"
  const yaf = yieldAfterFinanceOf(results)
  const rooms = results.hmoTotalRooms ?? data.roomCount ?? 0
  const roomRate = results.hmoAvgRoomRate ?? data.avgRoomRate ?? 0

  const feesAndRefurb = Math.round(results.totalPurchaseCost - price - results.sdltAmount)

  const y5 = results.fiveYearProjection[results.fiveYearProjection.length - 1]
  const capital = results.totalCapitalRequired
  // Net of selling costs: what the investor would actually walk away with
  // if they sold at year 5 (equityNet already takes off the assumed agent
  // and legal fees). Falls back to gross equity only if equityNet is absent.
  const saleCostPct = DEFAULT_SALE_COST_PCT
  const netGain = y5
    ? Math.round((y5.equityNet ?? y5.equity) - capital + y5.cumulativeCashFlow)
    : 0
  const fiveYrRoi = y5 && capital > 0 ? (netGain / capital) * 100 : undefined

  const rentSub =
    data.investmentType === "hmo" && rooms > 0 && roomRate > 0
      ? `${rooms} rooms × ${gbp(roomRate)}`
      : "Before voids and costs"

  return [
    { label: "Purchase Price", value: gbp(price), sub: "Before tax and fees" },
    { label: "Monthly Rent", value: gbp(rent), sub: rentSub },
    {
      label: "Gross Yield",
      value: formatPercent(results.grossYield),
      sub: price > 0 ? `${gbp(rent)} × 12 ÷ ${gbp(price)}` : undefined,
      positive: results.grossYield >= 6,
    },
    {
      label: "Monthly Cash Flow",
      value: signedGbp(cashFlow),
      sub:
        mortgage > 0
          ? `${gbp(income)} − ${gbp(mortgage)} mortgage − ${gbp(otherCosts)} costs`
          : `${gbp(income)} − ${gbp(otherCosts)} costs`,
      positive: cashFlow >= 0,
    },
    {
      label: "Total Acquisition",
      value: gbp(results.totalPurchaseCost),
      sub: `Price + ${taxName} + ${gbp(feesAndRefurb)} fees and refurb`,
    },
    {
      label: taxName,
      value: gbp(results.sdltAmount),
      sub: price > 0 ? `On ${gbp(price)}` : undefined,
    },
    {
      label: "Yield After Finance",
      value: formatPercent(yaf),
      sub: price > 0 ? `${signedGbp(results.annualCashFlow)} a year ÷ ${gbp(price)}` : undefined,
      positive: yaf >= 4,
    },
    fiveYrRoi !== undefined
      ? {
          label: "5-Yr ROI",
          value: formatPercent(fiveYrRoi),
          sub: `${signedGbp(netGain)} gain after ${saleCostPct}% selling costs ÷ ${gbp(capital)} cash in`,
          positive: fiveYrRoi >= 0,
        }
      : {
          label: "Cash-on-Cash",
          value: formatPercent(results.cashOnCashReturn),
          sub: capital > 0 ? `${signedGbp(results.annualCashFlow)} a year ÷ ${gbp(capital)}` : undefined,
          positive: results.cashOnCashReturn >= 5,
        },
  ]
}

// ── 2. Where the money goes ────────────────────────────────────────────

export interface MoneyRow {
  label: string
  /** null → "Not provided" */
  value: number | null
  note?: string
}

/**
 * The costs that make up Total Acquisition for BTL and HMO deals. The
 * rows always sum exactly to `results.totalPurchaseCost`: any difference
 * the engine adds that isn't one of the known inputs is shown as its own
 * "Other costs" row, never hidden.
 */
export function acquisitionBreakdown(
  data: PropertyFormData,
  results: CalculationResults,
): { rows: MoneyRow[]; total: number } {
  const taxName = results.sdltTaxName ?? "SDLT"
  const rows: MoneyRow[] = [
    { label: "Purchase price", value: data.purchasePrice },
    { label: taxName, value: results.sdltAmount },
    { label: "Legal fees", value: data.legalFees || 0 },
    { label: "Survey", value: data.surveyCosts || 0 },
    { label: "Refurbishment", value: data.refurbishmentBudget || 0 },
  ]
  const known = rows.reduce((s, r) => s + (r.value ?? 0), 0)
  const total = results.totalPurchaseCost
  const gap = Math.round((total - known) * 100) / 100
  if (Math.abs(gap) >= 0.5) {
    rows.push({ label: "Other costs", value: gap, note: "Set-up costs included by the calculator" })
  }
  return { rows, total }
}

export function financeRows(data: PropertyFormData, results: CalculationResults): MoneyRow[] {
  const isCash = data.purchaseType === "cash" || results.mortgageAmount <= 0
  const isBridge = data.purchaseType === "bridging-loan"
  const rows: MoneyRow[] = []
  if (isCash) {
    rows.push({ label: "Mortgage", value: 0, note: "Cash purchase" })
  } else {
    rows.push({
      label: isBridge ? "Bridging loan" : "Mortgage",
      value: results.mortgageAmount,
      note: isBridge
        ? undefined
        : `${100 - data.depositPercentage}% loan at ${data.interestRate}%, ${
            data.mortgageType === "interest-only" ? "interest only" : "repayment"
          }`,
    })
    if (!isBridge) {
      rows.push({ label: "Monthly mortgage payment", value: results.monthlyMortgagePayment ?? 0 })
    }
    rows.push({ label: "Deposit", value: results.depositAmount })
  }
  rows.push({ label: "Cash left in the deal", value: results.totalCapitalRequired })
  rows.push({
    label: "End value (GDV)",
    value: data.arv && data.arv > 0 ? data.arv : null,
  })
  return rows
}

// ── 3. Score legend ────────────────────────────────────────────────────

/** "55–69 = Fair Deal", from the one score scale. */
export function scoreLegend(total: number): string {
  const band = scoreBand(total)
  const i = SCORE_BANDS.indexOf(band)
  const upper = i > 0 ? SCORE_BANDS[i - 1].min - 1 : 100
  const lower = Number.isFinite(band.min) ? band.min : 0
  return `${lower}–${upper} = ${band.label}`
}

// ── 4. Deal summary ────────────────────────────────────────────────────

const TYPE_WORD: Record<string, string> = {
  "semi-detached": "semi-detached house",
  detached: "detached house",
  terraced: "terraced house",
  "end-terrace": "end-terrace house",
  bungalow: "bungalow",
  cottage: "cottage",
  house: "house",
  flat: "flat",
  commercial: "commercial property",
}

/** "Heap Bridge" from "Prettywood, Heap Bridge"; the postcode district otherwise. */
export function areaFrom(data: PropertyFormData): string | null {
  const parts = (data.address || "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^[A-Z]{1,2}\d[A-Z\d]?(\s*\d[A-Z]{2})?$/i.test(p))
  if (parts.length > 1) return parts[parts.length - 1]
  const district = (data.postcode || "").trim().split(/\s+/)[0]
  return district ? district.toUpperCase() : null
}

/**
 * The score's strongest and weakest categories, as a short clause.
 * null when the score has no category breakdown.
 */
export function scoreReason(score: ScoreResult | null | undefined): string | null {
  const cats = (score?.categories ?? []).filter((c) => c.maxScore > 0)
  if (cats.length === 0) return null
  const byShare = [...cats].sort((a, b) => a.score / a.maxScore - b.score / b.maxScore)
  const weakest = byShare[0]
  const strongest = byShare[byShare.length - 1]
  const w = `${weakest.name.toLowerCase()} (${Math.round(weakest.score)}/${weakest.maxScore})`
  if (strongest === weakest) return `scored on ${w}`
  const s = `${strongest.name.toLowerCase()} (${Math.round(strongest.score)}/${strongest.maxScore})`
  return `strongest on ${s}, held back by ${w}`
}

export function dealSummaryText(
  data: PropertyFormData,
  results: CalculationResults,
  score: ScoreResult | null | undefined,
): string {
  const type =
    TYPE_WORD[data.propertyTypeDetail ?? ""] ?? TYPE_WORD[data.propertyType] ?? "property"
  const beds = data.bedrooms > 0 ? `${data.bedrooms}-bed ` : ""
  const area = areaFrom(data)
  const where = area ? ` in ${area}` : ""
  const strategyWord =
    data.investmentType === "hmo" ? "HMO " : data.investmentType === "btl" ? "buy-to-let " : ""
  const article = /^(8|11-|18-|[aeiou])/i.test(`${beds}${strategyWord}${type}`) ? "An" : "A"

  const sentences: string[] = []
  if (isRentalStrategy(data.investmentType)) {
    sentences.push(
      `${article} ${beds}${strategyWord}${type}${where} for ${gbp(data.purchasePrice)}, ${gbp(
        results.totalPurchaseCost,
      )} all-in.`,
    )
    const cf = results.monthlyCashFlow
    sentences.push(
      `It rents for ${gbp(contractMonthlyRent(data, results))} a month, ${
        cf >= 0 ? `leaving ${gbp(cf)} a month` : `losing ${gbp(Math.abs(cf))} a month`
      } after the mortgage and costs.`,
    )
  } else if (data.investmentType === "flip") {
    sentences.push(
      `${article} ${beds}${type}${where} bought for ${gbp(data.purchasePrice)} and sold for ${gbp(
        data.arv ?? 0,
      )}, with ${signedGbp(results.flipNetProfit ?? 0)} net profit.`,
    )
  } else if (data.investmentType === "r2sa") {
    sentences.push(
      `${article} ${beds}${type}${where} let by the night, taking ${gbp(
        results.monthlyIncome,
      )} a month and ${signedGbp(results.monthlyCashFlow)} a month after costs.`,
    )
  } else {
    sentences.push(`${article} ${beds}${type}${where} for ${gbp(data.purchasePrice)}.`)
  }

  if (score) {
    const reason = scoreReason(score)
    sentences.push(
      reason
        ? `Score ${Math.round(score.total)}/100 (${score.label}): ${reason}.`
        : `Score ${Math.round(score.total)}/100 (${score.label}). Score breakdown not available for this deal.`,
    )
  }
  return sentences.join(" ")
}
