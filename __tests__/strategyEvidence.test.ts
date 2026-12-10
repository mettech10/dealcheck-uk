/**
 * Each strategy's evidence must match how it is let: an HMO's rental
 * evidence is room rents only, and benchmark figures are labelled by
 * where they really came from.
 */
import { describe, expect, test } from "vitest"
import { isRoomLetDeal, roomEvidenceFromResponse } from "@/lib/pdfEvidence"
import { benchmarkSourceLabel } from "@/lib/benchmarkSource"

describe("room-let deals", () => {
  test("HMO and BRRRR-to-HMO are room lets; BTL, SA and BRRRR-to-BTL are not", () => {
    expect(isRoomLetDeal({ investmentType: "hmo" })).toBe(true)
    expect(isRoomLetDeal({ investmentType: "brr", brrrExitStrategy: "hmo" })).toBe(true)
    expect(isRoomLetDeal({ investmentType: "brr", brrrExitStrategy: "btl" })).toBe(false)
    expect(isRoomLetDeal({ investmentType: "btl" })).toBe(false)
    expect(isRoomLetDeal({ investmentType: "r2sa" })).toBe(false)
  })
})

describe("room evidence mapping", () => {
  test("PropertyData room rents: listings and per-type averages", () => {
    const r = roomEvidenceFromResponse({
      success: true,
      source: "propertydata",
      listings: [
        { title: "Double (ensuite) — £650/mo", monthly_rent: 650, room_type: "Double (ensuite)", bills_included: "Yes", address: "BL9" },
        { title: "Single — £0/mo", monthly_rent: 0, room_type: "Single" },
      ],
      roomSummaries: [{ roomType: "Double (ensuite)", avgMonthly: 641.5, count: 12 }],
    })
    expect(r.roomComps).toEqual([
      { title: "Double (ensuite) — £650/mo", monthlyRent: 650, roomType: "Double (ensuite)", area: "BL9", billsIncluded: true, source: "PropertyData" },
    ])
    expect(r.roomSummary).toEqual([{ roomType: "Double (ensuite)", avgMonthly: 642, count: 12 }])
  })

  test("scraped SpareRoom listings", () => {
    const r = roomEvidenceFromResponse({
      success: true,
      source: "spareroom_live",
      listings: [{ title: "Large double, Bury", rentPcm: 525, roomType: "double", billsIncluded: false, area: "Bury BL9" }],
    })
    expect(r.roomComps[0]).toMatchObject({ monthlyRent: 525, billsIncluded: false, source: "SpareRoom" })
  })

  test("a failed or manual-search response gives no evidence (nothing invented)", () => {
    expect(roomEvidenceFromResponse({ success: false })).toEqual({ roomComps: [], roomSummary: [] })
    expect(roomEvidenceFromResponse({ success: true, source: "manual", listings: [] })).toEqual({ roomComps: [], roomSummary: [] })
    expect(roomEvidenceFromResponse(null)).toEqual({ roomComps: [], roomSummary: [] })
  })
})

describe("benchmark source labels", () => {
  test("measured Land Registry + VOA data is labelled as measured", () => {
    expect(benchmarkSourceLabel("Government data: Land Registry + VOA")).toEqual({
      label: "Land Registry and VOA rent data",
      measured: true,
    })
  })
  test("the hard-coded regional table is labelled as an estimate", () => {
    expect(benchmarkSourceLabel("Metusa Proprietary Regional Database").measured).toBe(false)
    expect(benchmarkSourceLabel("National average (postcode area not in database)").label).toMatch(/estimate/)
    expect(benchmarkSourceLabel(undefined).measured).toBe(false)
  })
})
