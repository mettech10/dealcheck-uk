import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"
import { calculateAll, estimateRefurbCost } from "@/lib/calculations"
import { contingencyPctFor, epcUpgradeFor, refurbEstimate, refurbScopeFor } from "@/lib/refurbRange"
import { RefurbRangeCard } from "@/components/analyse/refurb-range-card"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData
const brr = NON_BRIDGE_CASES.brrMortgage as PropertyFormData

describe("Refurb range (P3-07)", () => {
  test("low / base / high = × 0.85 / 1 / 1.25", () => {
    expect(refurbEstimate({ condition: "good", refurbishmentBudget: 20000 })).toMatchObject({ low: 17000, base: 20000, high: 25000 })
  })

  test("contingency tiers by scope: cosmetic 10%, medium 15%, heavy 20%", () => {
    expect(refurbScopeFor("good")).toBe("cosmetic")
    expect(refurbScopeFor("cosmetic")).toBe("cosmetic")
    expect(refurbScopeFor("full-refurb")).toBe("medium")
    expect(refurbScopeFor("structural")).toBe("heavy")
    expect(refurbEstimate({ condition: "cosmetic", refurbishmentBudget: 20000 })).toMatchObject({ contingencyPct: 10, contingency: 2000 })
    expect(refurbEstimate({ condition: "full-refurb", refurbishmentBudget: 20000 })).toMatchObject({ contingencyPct: 15, contingency: 3000 })
    expect(refurbEstimate({ condition: "structural", refurbishmentBudget: 20000 })).toMatchObject({ contingencyPct: 20, contingency: 4000 })
  })

  test("a user contingency overrides the tier (clamped 0–50)", () => {
    expect(contingencyPctFor({ condition: "structural", refurbContingencyPercent: 12 })).toBe(12)
    expect(contingencyPctFor({ condition: "structural", refurbContingencyPercent: 80 })).toBe(50)
  })

  test("BRRRR uses the tier when no contingency is given", () => {
    const tier = calculateAll({ ...brr, condition: "structural", refurbContingencyPercent: undefined })
    expect(tier.brrrrRefurbContingency).toBe(6000) // 20% of £30k
    const user = calculateAll({ ...brr, condition: "structural", refurbContingencyPercent: 10 })
    expect(user.brrrrRefurbContingency).toBe(3000)
  })
})

describe("EPC upgrade line", () => {
  test("A–C: no line", () => {
    for (const b of ["A", "B", "C"]) expect(epcUpgradeFor({ epcBand: b })).toBeNull()
    expect(epcUpgradeFor({ epcBand: undefined })).toBeNull()
  })

  test("D/E: line without an assumed cost; F/G: £3,500 E cost cap", () => {
    expect(epcUpgradeFor({ epcBand: "D" })).toMatchObject({ belowC: true, belowE: false, cost: 0, basis: "none" })
    expect(epcUpgradeFor({ epcBand: "f" })).toMatchObject({ belowE: true, cost: 3500, basis: "e_cost_cap" })
    expect(epcUpgradeFor({ epcBand: "E", epcUpgradeCost: 6000 })).toMatchObject({ cost: 6000, basis: "user" })
  })

  test("EPC cost is added to capital required, reported separately", () => {
    const base = calculateAll(btl)
    const g = calculateAll({ ...btl, epcBand: "G" })
    expect(g.totalCapitalRequired - base.totalCapitalRequired).toBe(3500)
    expect(g.refurbEstimate!.base).toBe(0)
    expect(g.refurbEstimate!.epcUpgrade!.cost).toBe(3500)
    expect(calculateAll({ ...btl, epcBand: "D" }).totalCapitalRequired).toBe(base.totalCapitalRequired)
  })
})

describe("estimateRefurbCost region match (bug fix)", () => {
  test("longest prefix wins: SW1 is central London, not 'S'", () => {
    const sqft = 1000
    // good = £12.50/sqft, flat × 0.85
    expect(estimateRefurbCost(sqft, "good", "flat", "SW1A 1AA")).toBe(Math.round(1000 * 12.5 * 0.85 * 1.5))
    expect(estimateRefurbCost(sqft, "good", "flat", "SW11 1AA")).toBe(Math.round(1000 * 12.5 * 0.85 * 1.35))
    expect(estimateRefurbCost(sqft, "good", "flat", "S1 2AB")).toBe(Math.round(1000 * 12.5 * 0.85 * 0.87))
    expect(estimateRefurbCost(sqft, "good", "flat", "M14 5AA")).toBe(Math.round(1000 * 12.5 * 0.85 * 0.9))
    // 'B' must not match Bristol 'BS' (not in the table → 1.0)
    expect(estimateRefurbCost(sqft, "good", "flat", "BS1 4DJ")).toBe(Math.round(1000 * 12.5 * 0.85 * 1.0))
  })
})

describe("Refurb card", () => {
  test("shows base with range, separate contingency, high-case toggle and EPC wording", () => {
    const d = { ...brr, condition: "full-refurb" as const, refurbContingencyPercent: undefined, epcBand: "D" }
    const html = renderToStaticMarkup(React.createElement(RefurbRangeCard, { data: d, results: calculateAll(d) }))
    expect(html).toContain("High case")
    expect(html).toContain("range £25,500–£37,500")
    expect(html).toContain("Contingency (15%, medium works)")
    expect(html).toContain("EPC upgrade (band D → C by 2030)")
    expect(html).toContain("Add a quote")
    expect(html).toContain("1 October 2030")
  })

  test("nothing to show with no refurb and no EPC line", () => {
    expect(renderToStaticMarkup(React.createElement(RefurbRangeCard, { data: btl, results: calculateAll(btl) }))).toBe("")
  })
})

test("region match uses the outward code, with or without a space", () => {
  const v = (pc: string) => estimateRefurbCost(1000, "good", "flat", pc)
  expect(v("SE1 1AA")).toBe(v("SE11AA"))
  expect(v("SE11 5AA")).toBe(Math.round(1000 * 12.5 * 0.85 * 1.25)) // SE11 → 'SE'
  expect(v("W1D 3QU")).toBe(Math.round(1000 * 12.5 * 0.85 * 1.5))
  expect(v("")).toBe(Math.round(1000 * 12.5 * 0.85))
})
