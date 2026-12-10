import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { applyHmoRooms, hmoRoomBreakdown } from "@/lib/hmoRooms"
import { HmoRoomsCard } from "@/components/analyse/hmo-rooms-card"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const hmo = NON_BRIDGE_CASES.hmo as PropertyFormData
const ROOMS = [
  { label: "Front double", rentPcm: 650, ensuite: true },
  { label: "Back double", rentPcm: 575 },
  { label: "Box room", rentPcm: 450, size: "single" as const },
  { label: "Loft", rentPcm: 600, ensuite: true },
]
const SUMMARIES = [
  { roomType: "Double (Ensuite)", avgMonthly: 625 },
  { roomType: "Double (Shared Bath)", avgMonthly: 575 },
  { roomType: "Single (Shared Bath)", avgMonthly: 500 },
]

describe("HMO room-by-room (P3-06)", () => {
  test("sum of room rents equals the headline gross rent", () => {
    const r = calculateAll({ ...hmo, hmoRooms: ROOMS })
    expect(r.hmoContractRentMonthly).toBe(2275)
    expect(r.hmoTotalRooms).toBe(4)
    expect(r.hmoAvgRoomRate).toBe(568.75)
    // Gross yield uses the contract rent: Σ rooms × 12 / price
    expect(r.grossYield).toBeCloseTo(((2275 * 12) / hmo.purchasePrice) * 100, 2)
  })

  test("an itemised list matches the equivalent count × average deal", () => {
    const itemised = calculateAll({ ...hmo, hmoRooms: ROOMS })
    const averaged = calculateAll({ ...hmo, roomCount: 4, avgRoomRate: 568.75, monthlyRent: 2275 })
    expect(itemised.monthlyCashFlow).toBe(averaged.monthlyCashFlow)
    expect(itemised.monthlyIncome).toBe(averaged.monthlyIncome)
  })

  test("void weeks apply per room", () => {
    const rows = hmoRoomBreakdown({ hmoRooms: ROOMS, bills: 400, voidWeeks: 4 })
    for (const r of rows) expect(r.effectiveRentPcm).toBeCloseTo((r.rentPcm * 48) / 52, 2)
    const sum = rows.reduce((s, r) => s + r.effectiveRentPcm, 0)
    expect(sum).toBeCloseTo((2275 * 48) / 52, 1)
    // hmoRoomVoidWeeks overrides voidWeeks
    expect(hmoRoomBreakdown({ hmoRooms: ROOMS, bills: 0, voidWeeks: 4, hmoRoomVoidWeeks: 0 })[0].effectiveRentPcm).toBe(650)
  })

  test("bills split per room", () => {
    expect(hmoRoomBreakdown({ hmoRooms: ROOMS, bills: 400, voidWeeks: 0 }).map((r) => r.billsSharePcm)).toEqual([100, 100, 100, 100])
  })

  test("local average comparison shows over / under %", () => {
    const rows = hmoRoomBreakdown({ hmoRooms: ROOMS, bills: 0, voidWeeks: 0 }, SUMMARIES)
    expect(rows[0]).toMatchObject({ localAveragePcm: 625, vsLocalPct: 4 }) // 650 vs 625
    expect(rows[1]).toMatchObject({ localAveragePcm: 575, vsLocalPct: 0 })
    expect(rows[2]).toMatchObject({ localAveragePcm: 500, vsLocalPct: -10 })
    // No summary for this type → no comparison
    expect(hmoRoomBreakdown({ hmoRooms: [{ rentPcm: 400, size: "single", ensuite: true }], bills: 0, voidWeeks: 0 }, SUMMARIES)[0].vsLocalPct).toBeNull()
  })

  test("licence amortisation: cost ÷ term, shown monthly", () => {
    const r = calculateAll({ ...hmo, hmoLicenceCost: 1200, hmoLicenceTermYears: 5 })
    expect(r.hmoLicenceAnnualAmortisation).toBe(240)
    expect(r.hmoLicenceMonthly).toBe(20)
    // default term 5 years
    expect(calculateAll({ ...hmo, hmoLicenceCost: 1000, hmoLicenceTermYears: undefined }).hmoLicenceMonthly).toBeCloseTo(16.67, 2)
  })

  test("without itemised rooms the breakdown uses count × average; non-HMO deals are untouched", () => {
    const rows = hmoRoomBreakdown({ roomCount: 3, avgRoomRate: 500, bills: 300, voidWeeks: 0 })
    expect(rows.map((r) => r.rentPcm)).toEqual([500, 500, 500])
    const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData
    expect(applyHmoRooms({ ...btl, hmoRooms: ROOMS })).toEqual({ ...btl, hmoRooms: ROOMS })
    expect(calculateAll({ ...btl, hmoRooms: ROOMS }).hmoRoomBreakdown).toBeUndefined()
  })

  test("rooms with no rent are ignored", () => {
    const d = applyHmoRooms({ ...hmo, hmoRooms: [...ROOMS, { rentPcm: 0 }] })
    expect(d.roomCount).toBe(4)
  })

  test("card renders rooms, totals, comparison and licence line", () => {
    const d = { ...hmo, hmoRooms: ROOMS, hmoLicenceCost: 1200, hmoLicenceTermYears: 5 }
    const html = renderToStaticMarkup(React.createElement(HmoRoomsCard, { data: d, results: calculateAll(d), localSummaries: SUMMARIES }))
    expect(html).toContain("Front double")
    expect(html).toContain("£2,275")
    expect(html).toContain("+4.0% vs £625")
    expect(html).toContain("-10.0% vs £500")
    expect(html).toContain("£20/mo in running costs")
  })
})
