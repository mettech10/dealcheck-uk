/**
 * Deal review checks: on the engine's own output every sum must pass
 * (a false "doesn't add up" would undermine the review), and a planted
 * error must be caught.
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import {
  REVIEW_TARGETS,
  itemsToLookAt,
  marketValueOf,
  median,
  reviewDeal,
  reviewStatusLine,
} from "@/lib/deal-review/checks"
import type { BackendResults, PropertyFormData } from "@/lib/types"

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

const STRATEGIES: Record<string, PropertyFormData> = {
  btl: deal(),
  hmo: deal({ investmentType: "hmo", monthlyRent: 3250, roomCount: 5, avgRoomRate: 650, bills: 450, hmoLicenceCost: 1000 }),
  brr: deal({
    investmentType: "brr",
    condition: "full-refurb",
    purchasePrice: 150000,
    refurbishmentBudget: 30000,
    arv: 220000,
    arvBasis: "comparables",
    refinanceLTV: 75,
    refinanceRate: 5.5,
    purchaseType: "bridging-loan",
    bridgingLTV: 70,
    bridgingMonthlyRate: 0.85,
    bridgingTermMonths: 9,
  }),
  flip: deal({
    investmentType: "flip",
    condition: "full-refurb",
    purchasePrice: 150000,
    refurbishmentBudget: 30000,
    arv: 240000,
    arvBasis: "agent",
    refurbKitchen: 10000,
    refurbContingencyPercent: 10,
    purchaseType: "cash",
  }),
  sa: deal({
    investmentType: "r2sa",
    saOwnershipType: "own",
    saNightlyRate: 110,
    saOccupancyRate: 65,
    saCleaningCostPerStay: 40,
    saAvgStayLengthNights: 3,
  }),
  r2sa: deal({
    investmentType: "r2sa",
    saOwnershipType: "rent-to-sa",
    purchasePrice: 0,
    saMonthlyLease: 900,
    saNightlyRate: 110,
    saOccupancyRate: 65,
    saCleaningCostPerStay: 40,
    saAvgStayLengthNights: 3,
    saSetupCosts: 5000,
  }),
}

describe("sums pass on the engine's own output", () => {
  for (const [name, data] of Object.entries(STRATEGIES)) {
    test(name, () => {
      const review = reviewDeal(data, calculateAll(data), null)
      const sums = review.items.filter((i) => i.group === "sums")
      expect(sums.length).toBeGreaterThan(0)
      for (const s of sums) expect({ id: s.id, status: s.status, detail: s.detail }).toMatchObject({ status: "pass" })
    })
  }
})

describe("planted errors are caught", () => {
  test("a wrong cash flow fails", () => {
    const data = deal()
    const results = { ...calculateAll(data) }
    results.monthlyCashFlow += 150
    const item = reviewDeal(data, results).items.find((i) => i.id === "sum.cashflow")!
    expect(item.status).toBe("fail")
    expect(item.detail).toContain("but the page shows")
  })
  test("a wrong SDLT fails", () => {
    const data = deal()
    const results = { ...calculateAll(data), sdltAmount: 1 }
    expect(reviewDeal(data, results).items.find((i) => i.id === "sum.sdlt")!.status).toBe("fail")
  })
})

describe("targets", () => {
  test("ROI uses annual cash flow ÷ money invested and the 20% target", () => {
    const data = deal()
    const r = calculateAll(data)
    const item = reviewDeal(data, r).items.find((i) => i.id === "target.roi")!
    const roi = (r.annualCashFlow / r.totalCapitalRequired) * 100
    expect(item.status).toBe(roi >= REVIEW_TARGETS.roiPct ? "pass" : "fail")
    expect(item.label).toContain("20%")
  })

  test("below market value: pass, fail, assumed and missing", () => {
    const data = deal({ purchasePrice: 150000 })
    const r = calculateAll(data)
    const hv = (estimate: number, confidence: string) =>
      ({ house_valuation: { estimate, confidence, source: "PropertyData" } }) as BackendResults
    expect(reviewDeal(data, r, hv(200000, "high")).items.find((i) => i.id === "target.bmv")!.status).toBe("pass")
    expect(reviewDeal(data, r, hv(170000, "high")).items.find((i) => i.id === "target.bmv")!.status).toBe("fail")
    expect(reviewDeal(data, r, hv(200000, "low")).items.find((i) => i.id === "target.bmv")!.status).toBe("assumed")
    expect(reviewDeal(data, r, null).items.find((i) => i.id === "target.bmv")!.status).toBe("missing")
  })

  test("rent-to-SA has no below-market-value test", () => {
    const data = STRATEGIES.r2sa
    expect(reviewDeal(data, calculateAll(data)).items.some((i) => i.id === "target.bmv")).toBe(false)
  })
})

describe("rent flag at 20% above the local median", () => {
  const withRent = (median_monthly_rent: number) =>
    ({ postcode_benchmark: { postcode_district: "BL9", median_monthly_rent } }) as unknown as BackendResults
  test("19% above passes, 20% above is flagged", () => {
    const data = deal({ monthlyRent: 1190 })
    const r = calculateAll(data)
    expect(reviewDeal(data, r, withRent(1000)).items.find((i) => i.id === "evidence.rent")!.status).toBe("pass")
    const data2 = deal({ monthlyRent: 1200 })
    expect(reviewDeal(data2, calculateAll(data2), withRent(1000)).items.find((i) => i.id === "evidence.rent")!.status).toBe("fail")
  })
  test("HMO room rate is compared with room rents", () => {
    const data = STRATEGIES.hmo
    const rooms = [500, 520, 540].map((monthlyRent) => ({ monthlyRent, source: "PropertyData" }))
    const item = reviewDeal(data, calculateAll(data), null, { roomRents: rooms }).items.find((i) => i.id === "evidence.room-rent")!
    expect(item.status).toBe("fail") // £650 vs £520 median = 25% above
  })
})

describe("inputs and helpers", () => {
  test("a lump-sum refurb on a BRRRR is marked not evidenced, no contingency missing", () => {
    const data = STRATEGIES.brr
    const items = reviewDeal(data, calculateAll(data)).items
    expect(items.find((i) => i.id === "input.refurb-itemised")!.status).toBe("assumed")
    expect(items.find((i) => i.id === "input.contingency")!.status).toBe("missing")
  })
  test("every strategy gets its own you-need-to-check list", () => {
    for (const data of Object.values(STRATEGIES)) {
      expect(reviewDeal(data, calculateAll(data)).items.filter((i) => i.status === "check").length).toBeGreaterThanOrEqual(3)
    }
  })
  test("status line and look-at order", () => {
    const data = deal({ surveyCosts: 0, voidWeeks: 0 })
    const review = reviewDeal(data, calculateAll(data), null)
    expect(reviewStatusLine(review)).toMatch(/^\d+ checks? passed · \d+ to look at · 3 for you to check$/)
    const order = itemsToLookAt(review).map((i) => i.status)
    expect(order).toEqual([...order].sort((a, b) => ["fail", "missing", "assumed"].indexOf(a) - ["fail", "missing", "assumed"].indexOf(b)))
  })
  test("median and market value", () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(median([])).toBeNull()
    const b = { sold_comparables: [100, 110, 120].map((price) => ({ price })) } as unknown as BackendResults
    expect(marketValueOf(b)).toMatchObject({ value: 110, evidenced: true })
  })
})

describe("evidence the page fetched itself", () => {
  const sold = [190000, 200000, 210000, 240000].map((price) => ({ price, source: "Rightmove sold" }))
  const item = (review: ReturnType<typeof reviewDeal>, id: string) => review.items.find((i) => i.id === id)!

  test("sold comparables on the page count, and give the market value", () => {
    const d = deal({ purchasePrice: 150000 })
    const without = reviewDeal(d, calculateAll(d), null, {})
    expect(item(without, "evidence.sold-comps")).toMatchObject({ status: "missing", detail: "No sold comparables found." })
    expect(item(without, "target.bmv").status).toBe("missing")

    const withSold = reviewDeal(d, calculateAll(d), null, { soldPrices: sold, soldAverage: 210000 })
    expect(item(withSold, "evidence.sold-comps")).toMatchObject({ status: "pass", detail: "4 sold comparables found." })
    // The House Valuation card's average, so the review quotes the page's figure.
    expect(item(withSold, "target.bmv")).toMatchObject({ status: "pass" })
    expect(item(withSold, "target.bmv").detail).toContain("£210,000 (average of 4 Rightmove sold prices nearby)")
  })

  test("falls back to the median without an average, and needs 3 sales", () => {
    expect(marketValueOf(null, { soldPrices: sold })).toMatchObject({ value: 205000, evidenced: true })
    expect(marketValueOf(null, { soldPrices: sold.slice(0, 2), soldAverage: 195000 })).toBeNull()
  })

  test("the backend's own valuation still comes first, as on the page", () => {
    const b = { house_valuation: { estimate: 180000, confidence: "high", source: "PropertyData" } } as unknown as BackendResults
    expect(marketValueOf(b, { soldPrices: sold, soldAverage: 210000 })).toMatchObject({ value: 180000 })
  })

  test("rental listings on the page give the local rent", () => {
    const d = deal({ monthlyRent: 1300 })
    const wholeRents = [950, 1000, 1050].map((monthlyRent) => ({ monthlyRent, source: "rental tab" }))
    const review = reviewDeal(d, calculateAll(d), null, { wholeRents })
    expect(item(review, "evidence.rent")).toMatchObject({ status: "fail" })
    expect(item(review, "evidence.rent").detail).toContain("median of 3 local rental listings of £1,000")
  })
})
