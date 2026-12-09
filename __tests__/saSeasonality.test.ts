import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { monthRevenue, saRevenueRange, seasonalRevenue, type SaMonth } from "@/lib/saSeasonality"
import { SaSeasonalityCard } from "@/components/analyse/sa-seasonality-card"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

// 12-month curve: winter low, summer high.
const OCC = [45, 50, 55, 65, 70, 80, 90, 92, 75, 65, 50, 55]
const ADR = [85, 85, 90, 100, 110, 125, 140, 145, 115, 100, 90, 110]
const CURVE: SaMonth[] = OCC.map((o, i) => ({ month: i + 1, occupancyPct: o, adr: ADR[i] }))
const EXPECTED_ANNUAL = OCC.reduce((s, o, i) => s + 30.4 * (o / 100) * ADR[i], 0)

const sa = (over: Partial<PropertyFormData> = {}): PropertyFormData =>
  ({
    ...(NON_BRIDGE_CASES.btlMortgage as PropertyFormData),
    investmentType: "r2sa",
    saOwnershipType: "own",
    saNightlyRate: 110,
    saOccupancyRate: 65,
    saPlatformFeePercent: 15,
    ...over,
  }) as PropertyFormData

describe("Seasonal revenue (P3-05)", () => {
  test("12-month curve: annual revenue is the sum of the months", () => {
    const r = seasonalRevenue(CURVE)!
    expect(r.annual).toBeCloseTo(EXPECTED_ANNUAL, 1)
    expect(r.months.map((m) => m.revenue).reduce((a, b) => a + b, 0)).toBeCloseTo(r.annual, 1)
    expect(r.months[6].revenue).toBeCloseTo(monthRevenue(90, 140), 2)
    expect(r.filledMonths).toEqual([])
  })

  test("missing months are filled with the average of the months present", () => {
    const partial = CURVE.filter((m) => m.month !== 1 && m.month !== 2)
    const r = seasonalRevenue(partial)!
    const avg = partial.reduce((s, m) => s + monthRevenue(m.occupancyPct, m.adr), 0) / partial.length
    expect(r.filledMonths).toEqual([1, 2])
    expect(r.months[0].revenue).toBeCloseTo(avg, 2)
    expect(r.annual).toBeCloseTo(avg * 2 + partial.reduce((s, m) => s + monthRevenue(m.occupancyPct, m.adr), 0), 1)
  })

  test("no valid month → null (flat model)", () => {
    expect(seasonalRevenue(undefined)).toBeNull()
    expect(seasonalRevenue([])).toBeNull()
    expect(seasonalRevenue([{ month: 13, occupancyPct: 50, adr: 100 }, { month: 2, occupancyPct: 150, adr: 100 }])).toBeNull()
  })

  test("engine uses the curve: monthly income = annual / 12, basis seasonal", () => {
    const r = calculateAll(sa({ saMonthlyCurve: CURVE }))
    expect(r.saRevenueBasis).toBe("seasonal")
    expect(r.monthlyIncome).toBeCloseTo(EXPECTED_ANNUAL / 12, 1)
  })

  test("without a curve behaviour is unchanged except the flat basis", () => {
    const r = calculateAll(sa())
    expect(r.saRevenueBasis).toBe("flat")
    expect(r.saSeasonality).toBeUndefined()
    expect(r.monthlyIncome).toBeCloseTo(110 * 0.65 * 30, 2)
  })

  test("platform fee % reduces net revenue exactly", () => {
    const a = calculateAll(sa({ saPlatformFeePercent: 3 }))
    const b = calculateAll(sa({ saPlatformFeePercent: 15 }))
    expect(a.monthlyCashFlow - b.monthlyCashFlow).toBeCloseTo(a.monthlyIncome * 0.12, 1)
  })
})

describe("Low / base / high range", () => {
  const comps = [
    { occupancyPct: 50, adr: 90 },
    { occupancyPct: 60, adr: 100 },
    { occupancyPct: 70, adr: 110 },
    { occupancyPct: 80, adr: 120 },
    { occupancyPct: 0, adr: 500 }, // invalid, dropped
  ]

  test("p25 / p50 / p75 of 365 × occ × adr; cash flow keeps the deal's costs", () => {
    const r = saRevenueRange(comps, { pctCosts: 0.4, fixedMonthly: 1000 })!
    // revenues: 16,425 · 21,900 · 28,105 · 35,040
    expect(r.n).toBe(4)
    expect(r.base.annualRevenue).toBe(Math.round((21900 + 28105) / 2))
    expect(r.low.annualRevenue).toBe(Math.round(16425 + 0.75 * (21900 - 16425)))
    expect(r.high.monthlyCashFlow).toBe(Math.round(((28105 + 0.25 * (35040 - 28105)) / 12) * 0.6 - 1000))
  })

  test("fewer than 3 comps → no range", () => {
    expect(saRevenueRange(comps.slice(0, 2), { pctCosts: 0.4, fixedMonthly: 0 })).toBeNull()
  })
})

describe("SA revenue card", () => {
  test("flat badge, rules reminder and range", () => {
    const d = sa()
    const html = renderToStaticMarkup(
      React.createElement(SaSeasonalityCard, {
        data: d,
        results: calculateAll(d),
        comps: [
          { occupancyPct: 50, adr: 90 },
          { occupancyPct: 60, adr: 100 },
          { occupancyPct: 70, adr: 110 },
        ],
      }),
    )
    expect(html).toContain("Flat assumption")
    expect(html).toContain("Base (median)")
    expect(html).toContain("registration scheme")
    expect(html).toContain("gov.uk/guidance/letting-out-a-self-catering-holiday-home-in-england-rules-and-regulations")
  })

  test("seasonal badge with a curve; nothing for non-SA deals", () => {
    const d = sa({ saMonthlyCurve: CURVE })
    expect(renderToStaticMarkup(React.createElement(SaSeasonalityCard, { data: d, results: calculateAll(d) }))).toContain("Seasonal (monthly curve)")
    const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData
    expect(renderToStaticMarkup(React.createElement(SaSeasonalityCard, { data: btl, results: calculateAll(btl) }))).toBe("")
  })
})
