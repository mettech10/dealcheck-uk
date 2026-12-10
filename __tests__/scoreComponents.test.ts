/**
 * P3-13 — score transparency and side-by-side strategies.
 *
 * 1. Component points + adjustments always add up to the total, across
 *    strategies, hard caps, the BRRRR SA-occupancy penalty and the
 *    comparables modifier.
 * 2. Each comparison column equals a single-strategy run of the same
 *    property (calculateAll + scoreDeal on the switcher-built form).
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal, type ScoreResult } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { applyCompsModifier } from "@/lib/discovery/compsModifier"
import { componentReason, confidenceLabel, scoreBreakdown } from "@/lib/scoreComponents"
import {
  COMPARE_STRATEGIES,
  compareStrategies,
  dataForStrategy,
  formatAssumed,
  runStrategy,
} from "@/lib/strategyComparison"
import { arvBasisFor, strategyDefaults } from "@/lib/strategyInputs"
import type { BackendResults, InvestmentType, PropertyFormData } from "@/lib/types"

const BASE = {
  address: "12 Test Road", postcode: "M14 5AA", propertyType: "terraced", bedrooms: 3,
  purchasePrice: 200000, buyerType: "additional", investmentType: "btl",
  purchaseType: "mortgage", depositPercentage: 25, interestRate: 5,
  mortgageTerm: 25, mortgageType: "interest-only", monthlyRent: 1100,
  voidWeeks: 2, managementFeePercent: 10, maintenancePercent: 5,
  maintenance: 0, insurance: 300, groundRent: 0, bills: 0,
  refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500,
  annualRentIncrease: 0, capitalGrowthRate: 0, condition: "good", tenureType: "freehold",
} as unknown as PropertyFormData


const BACKEND = {
  avg_sold_price: 230000,
  rent_comparables: [{ monthly_rent: 1050 }, { monthly_rent: 1150 }],
  article_4: { is_article_4: false, known: true },
} as unknown as BackendResults

/** A strong BTL (scores above every cap) so the caps actually bite. */
const STRONG = {
  ...BASE, purchasePrice: 90000, monthlyRent: 1200, interestRate: 4.5, bedrooms: 4,
} as PropertyFormData
const STRONG_BACKEND = { ...BACKEND, avg_sold_price: 160000 } as unknown as BackendResults

const sumOf = (s: ScoreResult) => {
  const b = scoreBreakdown(s)
  return b.components.reduce((t, c) => t + c.points, 0) + b.adjustments.reduce((t, a) => t + a.points, 0)
}

const scenarios: Array<[string, PropertyFormData, BackendResults | undefined]> = [
  ["btl", BASE, BACKEND],
  ["btl negative cashflow", { ...BASE, monthlyRent: 500, interestRate: 8 }, BACKEND],
  ["btl strong", STRONG, STRONG_BACKEND],
  ["btl short lease (cap 50)", { ...STRONG, tenureType: "leasehold", leaseYears: 60 } as PropertyFormData, STRONG_BACKEND],
  ["hmo", dataForStrategy(BASE, "hmo", BACKEND).data, BACKEND],
  ["hmo article 4", dataForStrategy(BASE, "hmo").data, { ...BACKEND, article_4: { is_article_4: true, known: true } } as unknown as BackendResults],
  ["brr", dataForStrategy(BASE, "brr", BACKEND).data, BACKEND],
  ["brr SA exit at 90% occupancy (penalty)", { ...dataForStrategy(BASE, "brr", BACKEND).data, brrrExitStrategy: "sa", saOccupancyRate: 90, saNightlyRate: 150 } as PropertyFormData, BACKEND],
  ["r2sa", dataForStrategy(BASE, "r2sa", BACKEND).data, BACKEND],
  ["flip", dataForStrategy(BASE, "flip", BACKEND).data, BACKEND],
]

describe("score components add up to the total", () => {
  for (const [name, data, backend] of scenarios) {
    test(name, () => {
      const score = scoreDeal(buildScoringInput(data, calculateAll(data), backend))
      const b = scoreBreakdown(score)
      expect(b.components.length).toBeGreaterThan(0)
      expect(sumOf(score)).toBe(score.total)
      // Itemised by the scorer itself — no catch-all row needed.
      expect(b.adjustments.some((a) => /not itemised/.test(a.label))).toBe(false)
      for (const c of b.components) {
        expect(c.points).toBeLessThanOrEqual(c.max)
        expect(c.reason.length).toBeGreaterThan(0)
      }
    })
  }

  test("a hard cap shows as a negative adjustment", () => {
    const strong = scoreDeal(buildScoringInput(STRONG, calculateAll(STRONG), STRONG_BACKEND))
    expect(strong.total).toBeGreaterThan(50) // precondition: the cap must bite
    const data = { ...STRONG, tenureType: "leasehold", leaseYears: 60 } as PropertyFormData
    const score = scoreDeal(buildScoringInput(data, calculateAll(data), STRONG_BACKEND))
    const b = scoreBreakdown(score)
    expect(score.total).toBe(50)
    expect(b.adjustments).toEqual([
      { kind: "cap", label: "Capped at 50: Lease under 70 years remaining", points: 50 - b.subtotal },
    ])
    expect(b.adjustments[0].points).toBeLessThan(0)
  })

  test("the BRRRR SA-occupancy penalty is itemised", () => {
    const data = { ...dataForStrategy(BASE, "brr", BACKEND).data, brrrExitStrategy: "sa", saOccupancyRate: 90, saNightlyRate: 150 } as PropertyFormData
    const score = scoreDeal(buildScoringInput(data, calculateAll(data), BACKEND))
    expect(score.adjustments).toContainEqual({ kind: "penalty", label: "Optimistic SA occupancy (above 80%)", points: -10 })
    expect(sumOf(score)).toBe(score.total)
  })

  test("the comps modifier is itemised and still sums", () => {
    const score = scoreDeal(buildScoringInput(BASE, calculateAll(BASE), BACKEND))
    // Asking price 15% above comparables → a negative comps adjustment.
    const adjusted = applyCompsModifier(score, {
      arv: 174000, pricePerSqft: null, medianSoldPrice: 174000, dispersionPct: 5,
      confidence: "high", compCount: 8, discountToArvPct: -15, comps: [], adjustments: [], excluded: [],
    } as never)
    expect(adjusted.compsAdjustment.applied).toBe(true)
    expect(adjusted.total).toBeLessThan(score.total)
    const last = adjusted.adjustments!.at(-1)!
    expect(last.kind).toBe("comps")
    expect(last.points).toBe(adjusted.total - score.total)
    expect(sumOf(adjusted)).toBe(adjusted.total)
  })

  test("older scores without itemised adjustments still reconcile", () => {
    const score = scoreDeal(buildScoringInput(BASE, calculateAll(BASE), BACKEND))
    const legacy: ScoreResult = { ...score, adjustments: undefined, total: Math.max(0, score.total - 7) }
    const b = scoreBreakdown(legacy)
    expect(sumOf(legacy)).toBe(legacy.total)
    expect(b.adjustments.at(-1)!.label).toMatch(/not itemised/)
  })

  test("reason names the weakest factor", () => {
    expect(
      componentReason({
        name: "Returns", score: 12, maxScore: 25,
        factors: [
          { name: "Gross Yield", score: 10, maxScore: 10, value: "6.6%" },
          { name: "Cash-on-Cash", score: 2, maxScore: 15, value: "3.1%" },
        ],
      }),
    ).toBe("Lost most on Cash-on-Cash (3.1%: 2/15); best on Gross Yield (10/10)")
    expect(componentReason({ name: "X", score: 5, maxScore: 5, factors: [{ name: "A", score: 5, maxScore: 5, value: "ok" }] }))
      .toBe("Full marks on every factor")
  })

  test("confidence label", () => {
    expect(confidenceLabel({ pct: 67, backed: 4, total: 6, level: "medium" }))
      .toBe("Medium data confidence: 4 of 6 key inputs backed by data (67%)")
  })
})

describe("compare strategies — parity with single-strategy runs", () => {
  test("each column equals calculateAll + scoreDeal on the switcher-built form", () => {
    const columns = compareStrategies(BASE, BACKEND)
    expect(columns.map((c) => c.strategy)).toEqual(COMPARE_STRATEGIES)
    for (const col of columns) {
      const { data } = dataForStrategy(BASE, col.strategy, BACKEND)
      const results = calculateAll(data)
      const score = scoreDeal(buildScoringInput(data, results, BACKEND))
      expect(col.results).toEqual(results)
      expect(col.score.total).toBe(score.total)
      expect(col.roi).toBe(results.cashOnCashReturn)
      expect(col.monthlyCashFlow).toBe(results.monthlyCashFlow)
      expect(col.capitalRequired).toBe(results.totalCapitalRequired)
      expect(col).toEqual(runStrategy(BASE, col.strategy, BACKEND))
    }
  })

  test("the current strategy is the user's own run, nothing assumed", () => {
    const results = calculateAll(BASE)
    const score = scoreDeal(buildScoringInput(BASE, results, BACKEND))
    const cur = compareStrategies(BASE, BACKEND, { results, score }).find((c) => c.isCurrent)!
    expect(cur.strategy).toBe("btl")
    expect(cur.results).toBe(results)
    expect(cur.score.total).toBe(score.total)
    expect(cur.assumed).toEqual([])
    // Without the page's run it is recomputed to the same numbers.
    const recomputed = compareStrategies(BASE, BACKEND).find((c) => c.isCurrent)!
    expect(recomputed.results).toEqual(results)
  })

  test("the built form matches what the switcher submits when suggestions are accepted", () => {
    for (const target of ["hmo", "brr", "r2sa"] as InvestmentType[]) {
      const { data } = dataForStrategy(BASE, target, BACKEND)
      expect(data.investmentType).toBe(target)
      for (const [k, v] of Object.entries(strategyDefaults(target, BASE))) {
        expect(data[k as keyof PropertyFormData]).toEqual(v)
      }
    }
    expect(dataForStrategy(BASE, "brr", BACKEND).data.arvBasis).toBe(arvBasisFor("comparables", BASE))
  })

  test("inputs that differ are listed as assumptions with their basis", () => {
    const hmo = dataForStrategy(BASE, "hmo", BACKEND)
    const keys = hmo.assumed.map((a) => a.key)
    expect(keys).toEqual(expect.arrayContaining(["roomCount", "avgRoomRate", "hmoLicenceCost"]))
    expect(hmo.assumed.find((a) => a.key === "avgRoomRate")).toMatchObject({ value: 550, unit: "gbp_pcm" })
    // Insurance was entered (300), so HMO keeps it and does not list it.
    expect(keys).not.toContain("insurance")
    expect(hmo.data.insurance).toBe(300)

    const brr = dataForStrategy(BASE, "brr", BACKEND)
    expect(brr.assumed.find((a) => a.key === "arv")).toMatchObject({ value: 230000, note: "area sold average" })
    expect(brr.assumed.find((a) => a.key === "refinanceLTV")).toMatchObject({ value: 75, unit: "pct" })

    // No sold comparables: the ARV is the rule-of-thumb estimate and tagged assumed.
    const noComps = dataForStrategy(BASE, "brr", null)
    expect(noComps.assumed.find((a) => a.key === "arv")).toMatchObject({ value: 260000, note: "purchase price + 30%" })
    expect(noComps.data.arvBasis).toBe("assumed")

    // Rent the user entered is carried over, not assumed.
    const sa = dataForStrategy({ ...BASE, investmentType: "hmo", roomCount: 4, avgRoomRate: 500 } as PropertyFormData, "btl")
    expect(sa.assumed.map((a) => a.key)).not.toContain("monthlyRent")
  })

  test("assumed values format with their units", () => {
    expect(formatAssumed({ value: 550, unit: "gbp_pcm" })).toBe("£550/mo")
    expect(formatAssumed({ value: 75, unit: "pct" })).toBe("75%")
    expect(formatAssumed({ value: 6, unit: "months" })).toBe("6 months")
    expect(formatAssumed({ value: "btl", unit: "text" })).toBe("btl")
  })
})
