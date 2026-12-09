/**
 * P3-15 — every results-page metric has a definition, and every formula
 * shown in a popover matches the engine (each definition's `compute`
 * is checked against calculateAll on real fixtures).
 */
import { describe, expect, test } from "vitest"
import { calculateAll, yieldOnTotalCostOf } from "@/lib/calculations"
import { METRIC_DEFINITIONS, type MetricId } from "@/lib/metricDefinitions"
import { buildStripMetrics, glossaryFor } from "@/lib/stripMetrics"
import {
  COMPLIANCE_PRESETS,
  COMPLIANCE_RULES_VERSION,
  COMPLIANCE_VERIFIED_ON,
  complianceApplies,
  complianceTotal,
  isAssumedCost,
} from "@/lib/compliance"
import type { InvestmentType, PropertyFormData } from "@/lib/types"

const BASE = {
  address: "12 Test Road", postcode: "M14 5AA", propertyType: "terraced", bedrooms: 3,
  purchasePrice: 200000, buyerType: "additional", investmentType: "btl",
  purchaseType: "mortgage", depositPercentage: 25, interestRate: 5.5,
  mortgageTerm: 25, mortgageType: "interest-only", monthlyRent: 1150,
  voidWeeks: 3, managementFeePercent: 10, maintenancePercent: 5,
  maintenance: 0, insurance: 350, groundRent: 0, bills: 0,
  refurbishmentBudget: 12000, legalFees: 1500, surveyCosts: 500,
  annualRentIncrease: 2, capitalGrowthRate: 3,
} as unknown as PropertyFormData

const FIXTURES: Record<string, PropertyFormData> = {
  btl: BASE,
  btlCash: { ...BASE, purchaseType: "cash" } as PropertyFormData,
  hmo: { ...BASE, investmentType: "hmo", roomCount: 5, avgRoomRate: 520, monthlyRent: 2600, bills: 350, hmoLicenceCost: 1000 } as PropertyFormData,
  brr: {
    ...BASE, investmentType: "brr", arv: 260000, refinanceLTV: 75, refinanceRate: 5.5, refinanceTermYears: 25,
    bridgingLTV: 70, bridgingMonthlyRate: 0.75, bridgingTermMonths: 6, purchaseType: "bridging-loan", brrrExitStrategy: "btl",
  } as PropertyFormData,
  saOwned: {
    ...BASE, investmentType: "r2sa", saOwnershipType: "own", saNightlyRate: 110, saOccupancyRate: 65,
    saPlatformFeePercent: 15, saCleaningCostPerStay: 60, saUtilitiesMonthly: 220, saSetupCosts: 6000,
  } as PropertyFormData,
  saLeased: {
    ...BASE, investmentType: "r2sa", saOwnershipType: "rent-to-sa", saMonthlyLease: 1100, saNightlyRate: 110, saOccupancyRate: 65,
    saPlatformFeePercent: 15, saCleaningCostPerStay: 60, saUtilitiesMonthly: 220,
  } as PropertyFormData,
  flip: {
    ...BASE, investmentType: "flip", arv: 270000, refurbishmentBudget: 35000, flipHoldingMonths: 6, purchaseType: "cash",
  } as PropertyFormData,
  withCompliance: {
    ...BASE, complianceItems: [{ id: "eicr", cost: 220 }, { id: "gas_safety", cost: 90 }, { id: "epc", cost: 80 }],
  } as PropertyFormData,
}

describe("every strip metric has a definition", () => {
  for (const [name, data] of Object.entries(FIXTURES)) {
    test(name, () => {
      const { items } = buildStripMetrics(data, calculateAll(data))
      expect(items.length).toBeGreaterThan(0)
      for (const item of items) {
        const def = METRIC_DEFINITIONS[item.id]
        expect(def, item.label).toBeDefined()
        expect(def.formula.length).toBeGreaterThan(5)
        expect(def.meaning.length).toBeGreaterThan(5)
        expect(def.basis.length).toBeGreaterThan(5)
      }
    })
  }

  test("the glossary covers every metric a strategy shows", () => {
    for (const [name, data] of Object.entries(FIXTURES)) {
      const ids = new Set(glossaryFor(data.investmentType))
      for (const item of buildStripMetrics(data, calculateAll(data)).items) {
        expect(ids.has(item.id), `${name}: ${item.id}`).toBe(true)
      }
    }
    expect(glossaryFor("development")).toEqual([])
  })

  test("yield on total cost is on the rental and SA-owned strips", () => {
    for (const k of ["btl", "hmo", "brr", "saOwned"]) {
      const ids = buildStripMetrics(FIXTURES[k], calculateAll(FIXTURES[k])).items.map((i) => i.id)
      expect(ids, k).toContain("yieldOnTotalCost")
    }
  })
})

/** Where the engine stores each metric. */
const ENGINE: Partial<Record<MetricId, (r: ReturnType<typeof calculateAll>) => number | undefined>> = {
  sdlt: (r) => r.sdltAmount,
  totalAcquisition: (r) => r.totalPurchaseCost,
  totalCapital: (r) => r.totalCapitalRequired,
  grossYield: (r) => r.grossYield,
  netYield: (r) => r.netYield,
  yieldAfterFinance: (r) => r.yieldAfterFinance,
  yieldOnTotalCost: (r) => yieldOnTotalCostOf(r),
  monthlyCashFlow: (r) => r.monthlyCashFlow,
  cashOnCash: (r) => r.cashOnCashReturn,
  flipGrossProfit: (r) => r.flipGrossProfit,
  flipNetProfit: (r) => r.flipNetProfit,
  flipRoi: (r) => r.flipROI,
  flipFinanceCosts: (r) => r.flipFinanceCosts,
  flipSellingCosts: (r) => r.flipSellingCosts,
  saMonthlyRevenue: (r) => r.monthlyIncome,
  saMonthlyNetProfit: (r) => r.monthlyCashFlow,
}

/** Rental formulas in words assume contract rent × 12; SA uses nightly revenue instead. */
const RENTAL_ONLY: MetricId[] = ["grossYield", "netYield", "yieldAfterFinance"]

describe("popover formulas match the code", () => {
  for (const [name, data] of Object.entries(FIXTURES)) {
    test(name, () => {
      const r = calculateAll(data)
      let checked = 0
      for (const [id, engine] of Object.entries(ENGINE) as Array<[MetricId, (r: ReturnType<typeof calculateAll>) => number | undefined]>) {
        if (data.investmentType === "r2sa" && RENTAL_ONLY.includes(id)) continue
        const computed = METRIC_DEFINITIONS[id].compute?.(data, r)
        if (computed === null || computed === undefined) continue
        const actual = engine(r)
        if (actual === undefined) continue
        expect(computed, `${name}: ${id}`).toBeCloseTo(actual, 1)
        checked++
      }
      expect(checked, name).toBeGreaterThan(3)
    })
  }

  test("5-year ROI formula matches the strip", () => {
    const r = calculateAll(BASE)
    const strip = buildStripMetrics(BASE, r).items.find((i) => i.id === "fiveYearRoi")!
    const v = METRIC_DEFINITIONS.fiveYearRoi.compute!(BASE, r)!
    expect(Number(strip.value.replace("%", ""))).toBeCloseTo(v, 1)
  })

  test("SA break-even occupancy and revenue : rent match the strip", () => {
    const d = FIXTURES.saLeased
    const r = calculateAll(d)
    const items = buildStripMetrics(d, r).items
    const occ = METRIC_DEFINITIONS.saBreakEvenOccupancy.compute!(d, r)!
    expect(items.find((i) => i.id === "saBreakEvenOccupancy")!.value).toBe(`${occ.toFixed(1)}%`)
    const ratio = METRIC_DEFINITIONS.saRevenueToRent.compute!(d, r)!
    expect(items.find((i) => i.id === "saRevenueToRent")!.value).toBe(`${ratio.toFixed(2)}×`)
  })
})

describe("yield on total cost", () => {
  test("net income over total acquisition cost, below net yield when costs are added", () => {
    const r = calculateAll(BASE)
    const expected = ((r.monthlyIncome * 12 - r.annualRunningCosts) / r.totalPurchaseCost) * 100
    expect(yieldOnTotalCostOf(r)).toBeCloseTo(expected, 2)
    expect(yieldOnTotalCostOf(r)).toBeLessThan(r.netYield)
  })

  test("zero where there is no purchase", () => {
    expect(yieldOnTotalCostOf(calculateAll(FIXTURES.saLeased))).toBe(0)
    expect(yieldOnTotalCostOf(calculateAll(FIXTURES.flip))).toBe(0)
  })
})

describe("compliance presets", () => {
  test("versioned, sourced on gov.uk, editable placeholder costs", () => {
    expect(COMPLIANCE_RULES_VERSION).toMatch(/^compliance-england-/)
    expect(COMPLIANCE_VERIFIED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(COMPLIANCE_PRESETS.map((p) => p.id)).toEqual(["gas_safety", "eicr", "alarms", "epc"])
    for (const p of COMPLIANCE_PRESETS) {
      expect(p.source_url).toMatch(/^https:\/\/www\.gov\.uk\//)
      expect(p.assumed_cost).toBeGreaterThan(0)
    }
    expect(isAssumedCost({ id: "epc", cost: 80 })).toBe(true)
    expect(isAssumedCost({ id: "epc", cost: 95 })).toBe(false)
  })

  test("ticked items add to acquisition cost and capital, once", () => {
    const without = calculateAll(BASE)
    const withC = calculateAll(FIXTURES.withCompliance)
    expect(complianceTotal(FIXTURES.withCompliance)).toBe(390)
    expect(withC.totalPurchaseCost - without.totalPurchaseCost).toBe(390)
    expect(withC.totalCapitalRequired - without.totalCapitalRequired).toBe(390)
    expect(withC.monthlyCashFlow).toBe(without.monthlyCashFlow)
    expect(withC.cashOnCashReturn).toBeLessThan(without.cashOnCashReturn)
  })

  test("BRRRR: compliance is cash in and stays in the deal", () => {
    const items = [{ id: "eicr", cost: 200 }]
    const a = calculateAll(FIXTURES.brr)
    const b = calculateAll({ ...FIXTURES.brr, complianceItems: items } as PropertyFormData)
    expect(b.brrrrTotalCashInvested! - a.brrrrTotalCashInvested!).toBe(200)
    expect(b.totalCapitalRequired - a.totalCapitalRequired).toBe(200)
  })

  test("SA owned counts it; leased SA, flip, Wales and Scotland do not", () => {
    const items = [{ id: "epc", cost: 80 }]
    const add = (d: PropertyFormData) => ({ ...d, complianceItems: items }) as PropertyFormData
    expect(calculateAll(add(FIXTURES.saOwned)).totalPurchaseCost - calculateAll(FIXTURES.saOwned).totalPurchaseCost).toBe(80)
    expect(calculateAll(add(FIXTURES.saLeased)).totalCapitalRequired).toBe(calculateAll(FIXTURES.saLeased).totalCapitalRequired)
    expect(calculateAll(add(FIXTURES.flip)).totalCapitalRequired).toBe(calculateAll(FIXTURES.flip).totalCapitalRequired)
    for (const nation of ["wales", "scotland"] as const) {
      const d = { ...add(BASE), nation } as PropertyFormData
      expect(complianceApplies(d)).toBe(false)
      expect(calculateAll(d).totalCapitalRequired).toBe(calculateAll({ ...BASE, nation } as PropertyFormData).totalCapitalRequired)
    }
    const strategies: InvestmentType[] = ["btl", "hmo", "brr"]
    for (const s of strategies) expect(complianceApplies({ investmentType: s })).toBe(true)
  })
})
