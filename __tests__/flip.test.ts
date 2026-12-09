/**
 * P3-14 — flip headline metrics, break-even sale price and sensitivities.
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { annualisedReturn, flipBreakEvenPrice, marginOfSafetyPct } from "@/lib/flipMetrics"
import { flipSensitivities } from "@/lib/flipSensitivity"
import type { PropertyFormData } from "@/lib/types"

const FLIP = {
  address: "12 Test Road", postcode: "M14 5AA", propertyType: "terraced", bedrooms: 3,
  purchasePrice: 180000, arv: 260000, arvBasis: "comparables", buyerType: "additional",
  investmentType: "flip", purchaseType: "bridging-loan", depositPercentage: 25,
  bridgingMonthlyRate: 0.85, bridgingArrangementFee: 2, bridgingExitFee: 1,
  interestRate: 5, mortgageTerm: 25, mortgageType: "interest-only",
  refurbishmentBudget: 35000, refurbContingencyPercent: 10, flipHoldingMonths: 7,
  flipCouncilTaxMonthly: 140, flipInsuranceMonthly: 45, flipUtilitiesMonthly: 80, flipServiceChargeMonthly: 0,
  flipAgentFeePercent: 1.5, flipSaleLegalFees: 1350.5, flipMarketingCosts: 600,
  flipOwnershipStructure: "individual", flipTaxTreatment: "trading", flipTaxBand: "higher",
  legalFees: 1800, surveyCosts: 650, monthlyRent: 0, voidWeeks: 0,
  managementFeePercent: 0, maintenancePercent: 0, maintenance: 0, insurance: 0, groundRent: 0, bills: 0,
  annualRentIncrease: 0, capitalGrowthRate: 0,
} as unknown as PropertyFormData

const variants: Array<[string, Partial<PropertyFormData>]> = [
  ["bridging, trading", {}],
  ["cash, CGT", { purchaseType: "cash", flipTaxTreatment: "investment" } as Partial<PropertyFormData>],
  ["mortgage, limited company", { purchaseType: "mortgage", flipOwnershipStructure: "limited-company" } as Partial<PropertyFormData>],
  ["loss-making", { arv: 200000 }],
  ["3% agent fee, long hold", { flipAgentFeePercent: 3, flipHoldingMonths: 14 }],
]

describe("break-even sale price", () => {
  for (const [name, over] of variants) {
    test(`plugging it in as ARV gives exactly £0 pre-tax profit — ${name}`, () => {
      const data = { ...FLIP, ...over } as PropertyFormData
      const r = calculateAll(data)
      const be = r.flipBreakEvenPrice!
      expect(Number.isInteger(be)).toBe(true)
      expect(calculateAll({ ...data, arv: be }).flipPreTaxProfit).toBe(0)
      // ...and it is the lowest such price: £1 less loses money.
      expect(calculateAll({ ...data, arv: be - 1 }).flipPreTaxProfit).toBeLessThan(0)
    })
  }

  test("total project cost + pre-tax profit = ARV (all costs incl. holding, finance, selling)", () => {
    const r = calculateAll(FLIP)
    const fixed =
      r.flipAcquisitionCost! + r.flipRefurbTotal! + r.flipHoldingCostsTotal! + r.flipFinanceTotal! +
      FLIP.flipSaleLegalFees! + r.flipMarketingCosts!
    expect(r.flipTotalProjectCost).toBeCloseTo(fixed + r.flipAgentFee!, 6)
    expect(Math.round(FLIP.arv! - r.flipTotalProjectCost!)).toBe(r.flipPreTaxProfit)
    expect(r.flipBreakEvenPrice).toBe(flipBreakEvenPrice(fixed, 1.5))
  })

  test("pure helper: steps to the first £ of zero profit", () => {
    // 1.5% agent fee on £100,000 = £1,500; fixed 98,500 → profit 0 at 100,000.
    expect(flipBreakEvenPrice(98500, 1.5)).toBe(100000)
    expect(flipBreakEvenPrice(1000, 0)).toBe(1000)
    expect(flipBreakEvenPrice(0, 1.5)).toBe(0)
  })

  test("margin of safety = (ARV − break-even) / ARV", () => {
    const r = calculateAll(FLIP)
    const expected = ((FLIP.arv! - r.flipBreakEvenPrice!) / FLIP.arv!) * 100
    expect(r.flipMarginOfSafetyPct).toBeCloseTo(expected, 2)
    expect(marginOfSafetyPct(200000, 180000)).toBe(10)
    expect(marginOfSafetyPct(200000, 220000)).toBe(-10)
    expect(calculateAll({ ...FLIP, arv: 200000 } as PropertyFormData).flipMarginOfSafetyPct).toBeLessThan(0)
  })

  test("profit on cost = pre-tax profit / total project cost", () => {
    const r = calculateAll(FLIP)
    expect(r.flipProfitOnCostPct).toBeCloseTo((r.flipPreTaxProfit! / r.flipTotalProjectCost!) * 100, 2)
  })
})

describe("annualised ROI", () => {
  test("((1 + ROI)^(12/months)) − 1", () => {
    expect(annualisedReturn(10, 12)).toBeCloseTo(10, 10)
    expect(annualisedReturn(10, 6)).toBeCloseTo(21, 10) // 1.1² − 1
    expect(annualisedReturn(21, 24)).toBeCloseTo(10, 10) // √1.21 − 1
    expect(annualisedReturn(-50, 6)).toBeCloseTo(-75, 10) // 0.5² − 1
    expect(annualisedReturn(-100, 6)).toBe(-100)
    expect(annualisedReturn(10, 0)).toBeNull()
  })

  test("engine uses post-tax ROI over the holding period", () => {
    const r = calculateAll(FLIP)
    const expected = (Math.pow(1 + r.flipPostTaxROI! / 100, 12 / 7) - 1) * 100
    expect(r.flipAnnualisedROI).toBeCloseTo(expected, 2)
    expect(calculateAll({ ...FLIP, flipHoldingMonths: 0 } as PropertyFormData).flipAnnualisedROI).toBeUndefined()
  })
})

describe("sensitivities", () => {
  const rows = flipSensitivities(FLIP)
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]))

  test("rows: base, ARV ±5/10%, refurb +10/20%, +2/+4 months", () => {
    expect(rows.map((r) => r.key)).toEqual([
      "base", "arv-10", "arv-5", "arv5", "arv10", "refurb+10", "refurb+20", "months+2", "months+4",
    ])
    expect(byKey.base.preTaxProfit).toBe(calculateAll(FLIP).flipPreTaxProfit)
    expect(byKey.base.deltaPreTax).toBe(0)
  })

  test("each row equals a direct recalculation", () => {
    const cases: Array<[string, Partial<PropertyFormData>]> = [
      ["arv-10", { arv: 234000 }], ["arv-5", { arv: 247000 }], ["arv5", { arv: 273000 }], ["arv10", { arv: 286000 }],
      ["refurb+10", { refurbishmentBudget: 38500 }], ["refurb+20", { refurbishmentBudget: 42000 }],
      ["months+2", { flipHoldingMonths: 9 }], ["months+4", { flipHoldingMonths: 11 }],
    ]
    const base = calculateAll(FLIP).flipPreTaxProfit!
    for (const [key, over] of cases) {
      const direct = calculateAll({ ...FLIP, ...over } as PropertyFormData)
      expect(byKey[key].preTaxProfit, key).toBe(direct.flipPreTaxProfit)
      expect(byKey[key].postTaxProfit, key).toBe(direct.flipPostTaxProfit)
      expect(byKey[key].postTaxRoiPct, key).toBe(direct.flipPostTaxROI)
      expect(byKey[key].deltaPreTax, key).toBe(direct.flipPreTaxProfit! - base)
    }
  })

  test("values move the right way and by the expected amounts", () => {
    // ARV −10%: lose £26,000 of price, save 1.5% agent fee on it (£390).
    expect(byKey["arv-10"].deltaPreTax).toBe(-26000 + 390)
    expect(byKey["arv10"].deltaPreTax).toBe(26000 - 390)
    // Refurb +10%: £3,500 more budget plus 10% contingency on it.
    expect(byKey["refurb+10"].deltaPreTax).toBe(-3850)
    // Two more months: holding costs (£265/mo) + bridging interest on the loan.
    const loan = 180000 * 0.75
    const extraInterest = Math.round(loan * 0.0085 * 2)
    expect(byKey["months+2"].deltaPreTax).toBeCloseTo(-(265 * 2) - extraInterest, -1)
    expect(byKey["months+4"].deltaPreTax).toBeLessThan(byKey["months+2"].deltaPreTax)
  })
})
