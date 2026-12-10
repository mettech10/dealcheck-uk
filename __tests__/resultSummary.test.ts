/**
 * The result page's headline figures, cost breakdown and summary must
 * reconcile with the engine — nothing on the page may be a number the
 * engine didn't produce.
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import {
  acquisitionBreakdown,
  areaFrom,
  buildRentalHeadlineMetrics,
  dealSummaryText,
  financeRows,
  scoreLegend,
  scoreReason,
} from "@/lib/resultSummary"
import type { PropertyFormData } from "@/lib/types"

function deal(overrides: Partial<PropertyFormData> = {}): PropertyFormData {
  return {
    address: "Prettywood, Heap Bridge",
    postcode: "BL9 7HX",
    purchasePrice: 200000,
    propertyType: "house",
    investmentType: "btl",
    bedrooms: 3,
    condition: "good",
    buyerType: "additional",
    refurbishmentBudget: 12000,
    legalFees: 1500,
    surveyCosts: 402,
    purchaseType: "mortgage",
    depositPercentage: 25,
    interestRate: 5.0,
    mortgageTerm: 25,
    mortgageType: "interest-only",
    monthlyRent: 950,
    voidWeeks: 2,
    managementFeePercent: 10,
    insurance: 300,
    maintenance: 0,
    maintenancePercent: 10,
    groundRent: 0,
    bills: 0,
    annualRentIncrease: 3,
    ...overrides,
  } as PropertyFormData
}

const hmoDeal = () =>
  deal({
    investmentType: "hmo",
    monthlyRent: 3250,
    roomCount: 5,
    avgRoomRate: 650,
    bills: 450,
    managementFeePercent: 12,
    hmoLicenceCost: 1000,
  })

const pounds = (s: string) => Number(s.replace(/[^0-9.\-−]/g, "").replace("−", "-"))

describe("acquisition breakdown", () => {
  test.each([
    ["BTL", deal()],
    ["HMO", hmoDeal()],
    ["cash BTL", deal({ purchaseType: "cash" })],
  ])("%s rows add up exactly to Total Acquisition", (_n, d) => {
    const r = calculateAll(d)
    const { rows, total } = acquisitionBreakdown(d, r)
    expect(total).toBe(r.totalPurchaseCost)
    expect(rows.reduce((s, x) => s + (x.value ?? 0), 0)).toBeCloseTo(r.totalPurchaseCost, 2)
    // No unexplained gap for these inputs.
    expect(rows.find((x) => x.label === "Other costs")).toBeUndefined()
  })

  test("£200k / £11,500 SDLT / £13,902 of fees and refurb → £225,402", () => {
    const d = hmoDeal()
    const r = calculateAll(d)
    expect(r.sdltAmount).toBe(11500)
    expect(r.totalPurchaseCost).toBe(225402)
    const { rows } = acquisitionBreakdown(d, r)
    expect(rows.map((x) => x.value)).toEqual([200000, 11500, 1500, 402, 12000])
  })

  test("a gap the engine adds is shown as its own row, never hidden", () => {
    const d = deal()
    const r = { ...calculateAll(d) }
    r.totalPurchaseCost += 750
    const { rows } = acquisitionBreakdown(d, r)
    expect(rows.at(-1)).toMatchObject({ label: "Other costs", value: 750 })
  })
})

describe("headline metrics", () => {
  test("investor order, 8 figures", () => {
    const d = hmoDeal()
    const m = buildRentalHeadlineMetrics(d, calculateAll(d))
    expect(m.map((x) => x.label)).toEqual([
      "Purchase Price",
      "Monthly Rent",
      "Gross Yield",
      "Monthly Cash Flow",
      "Total Acquisition",
      "SDLT",
      "Yield After Finance",
      "5-Yr ROI",
    ])
  })

  test("values match the engine and each formula line reconciles", () => {
    const d = hmoDeal()
    const r = calculateAll(d)
    const m = Object.fromEntries(buildRentalHeadlineMetrics(d, r).map((x) => [x.label, x]))

    expect(pounds(m["Total Acquisition"].value)).toBe(r.totalPurchaseCost)
    expect(pounds(m["SDLT"].value)).toBe(r.sdltAmount)
    expect(pounds(m["Monthly Rent"].value)).toBe(3250)
    expect(m["Monthly Rent"].sub).toBe("5 rooms × £650")

    // Gross yield: rent × 12 ÷ price
    expect(m["Gross Yield"].sub).toBe("£3,250 × 12 ÷ £200,000")
    expect(r.grossYield).toBeCloseTo((3250 * 12 * 100) / 200000, 2)

    // Cash flow: income − mortgage − costs adds back to the cash flow
    const [income, mortgage, costs] = m["Monthly Cash Flow"].sub!
      .split("−")
      .map((p) => pounds(p))
    expect(Math.abs(income - mortgage - costs - r.monthlyCashFlow)).toBeLessThanOrEqual(1)
    expect(mortgage).toBe(Math.round(r.monthlyMortgagePayment))

    // Yield after finance: annual cash flow ÷ price
    const yaf = (r.annualCashFlow / 200000) * 100
    expect(r.yieldAfterFinance).toBeCloseTo(yaf, 1)

    // 5-yr ROI: year-5 gain AFTER 3% selling costs ÷ cash in
    const y5 = r.fiveYearProjection.at(-1)!
    const net = y5.propertyValue * 0.97 - y5.loanBalance! - r.totalCapitalRequired + y5.cumulativeCashFlow
    expect(pounds(m["5-Yr ROI"].value)).toBeCloseTo((net / r.totalCapitalRequired) * 100, 0)
    expect(pounds(m["5-Yr ROI"].value)).toBeLessThan((y5.totalReturn / r.totalCapitalRequired) * 100)
    expect(m["5-Yr ROI"].sub).toContain("after 3% selling costs")
  })
})

describe("finance rows", () => {
  test("mortgage, payment, deposit and cash in come from the engine; GDV not provided for a BTL", () => {
    const d = deal()
    const r = calculateAll(d)
    const rows = Object.fromEntries(financeRows(d, r).map((x) => [x.label, x]))
    expect(rows["Mortgage"].value).toBe(150000)
    expect(rows["Mortgage"].note).toBe("75% loan at 5%, interest only")
    expect(rows["Monthly mortgage payment"].value).toBe(r.monthlyMortgagePayment)
    expect(rows["Cash left in the deal"].value).toBe(r.totalCapitalRequired)
    expect(rows["End value (GDV)"].value).toBeNull()
  })
})

describe("score legend and summary", () => {
  test("legend uses the real bands", () => {
    expect(scoreLegend(58)).toBe("55–69 = Fair Deal")
    expect(scoreLegend(90)).toBe("85–100 = Exceptional")
    expect(scoreLegend(10)).toBe("0–24 = Poor Deal")
  })

  test("area comes from the address, else the postcode district", () => {
    expect(areaFrom(deal())).toBe("Heap Bridge")
    expect(areaFrom(deal({ address: "12 High Street" }))).toBe("BL9")
    expect(areaFrom(deal({ address: "Flat 2, Bury, BL9 7HX" }))).toBe("Bury")
  })

  test("summary is built from the deal's own figures and real score categories", () => {
    const d = hmoDeal()
    const r = calculateAll(d)
    const score = scoreDeal(buildScoringInput(d, r, undefined))
    const text = dealSummaryText(d, r, score)
    expect(text).toContain("A 3-bed HMO house in Heap Bridge for £200,000, £225,402 all-in.")
    expect(text).toContain("It rents for £3,250 a month")
    expect(text).toContain(`Score ${Math.round(score.total)}/100 (${score.label})`)
    expect(text).toContain(scoreReason(score)!)
  })

  test("no score breakdown → says so instead of inventing a reason", () => {
    const d = deal()
    const r = calculateAll(d)
    const text = dealSummaryText(d, r, {
      total: 58,
      label: "Fair Deal",
      colour: "amber",
      categories: [],
      warnings: [],
      criticalFlags: [],
    })
    expect(text).toContain("Score breakdown not available for this deal.")
  })

  test("negative cash flow is described as a loss", () => {
    const d = deal({ monthlyRent: 400 })
    const text = dealSummaryText(d, calculateAll(d), null)
    expect(text).toMatch(/losing £[\d,]+ a month/)
  })
})
