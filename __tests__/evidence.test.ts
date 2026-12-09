import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { buildEvidence, dataConfidence, FORM_DEFAULT_INTEREST_RATE } from "@/lib/evidence"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const TODAY = "2026-12-09"
const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData
const ev = (d: PropertyFormData, ctx = {}) => buildEvidence(d, calculateAll(d), { today: TODAY, ...ctx })
const row = (rows: ReturnType<typeof ev>, field: string) => rows.find((r) => r.field === field)!

describe("Evidence builder (P3-01)", () => {
  test("missing comps → assumption rows, typed values → user", () => {
    const rows = ev(btl)
    expect(row(rows, "purchasePrice").source).toBe("user")
    expect(row(rows, "monthlyRent").source).toBe("user")
    expect(row(rows, "marketValue")).toMatchObject({ source: "assumption", value: null })
    expect(row(rows, "marketRent")).toMatchObject({ source: "assumption", value: null })
  })

  test("loaded comps carry source, sample size, range and date", () => {
    const rows = ev(btl, {
      comparables: { avgSoldPrice: 205000, soldCount: 3, estimatedRent: 1000, rentRange: { low: 900, high: 1100 }, soldSource: "propertydata" },
      pdf: {
        soldComps: [
          { address: "a", price: 195000, date: "2026-03-01" },
          { address: "b", price: 205000, date: "2026-07-15" },
          { address: "c", price: 215000, date: "2025-11-20" },
        ],
        rentalSummary: { averageRent: 1000, minRent: 900, maxRent: 1100, count: 12 },
      },
    })
    expect(row(rows, "marketValue")).toMatchObject({ source: "land_registry", sampleSize: 3, range: { low: 195000, high: 215000 }, asOf: "2026-07-15" })
    expect(row(rows, "marketRent")).toMatchObject({ source: "listings", sampleSize: 12, range: { low: 900, high: 1100 } })
  })

  test("listing price that matches the purchase price is sourced to the listing", () => {
    const rows = ev(btl, { listing: { price: btl.purchasePrice, url: "https://www.rightmove.co.uk/properties/1", source: "rightmove" } })
    expect(row(rows, "purchasePrice")).toMatchObject({ source: "listings", url: "https://www.rightmove.co.uk/properties/1" })
  })

  test("form-default interest rate is an assumption; a changed one is user", () => {
    expect(row(ev({ ...btl, interestRate: FORM_DEFAULT_INTEREST_RATE }), "interestRate").source).toBe("assumption")
    expect(row(ev({ ...btl, interestRate: 4.79 }), "interestRate").source).toBe("user")
  })

  test("assumed ARV is flagged; cash deals have no interest-rate row", () => {
    const brr = NON_BRIDGE_CASES.brrMortgage as PropertyFormData
    expect(row(ev({ ...brr, arvBasis: "assumed" }), "arv").source).toBe("assumption")
    expect(ev(NON_BRIDGE_CASES.btlCash as PropertyFormData).some((r) => r.field === "interestRate")).toBe(false)
  })

  test("tax rules row cites the official source; Wales unverified is an assumption", () => {
    expect(row(ev(btl), "transactionTaxRules")).toMatchObject({ source: "official", url: expect.stringContaining("gov.uk") })
    expect(row(ev({ ...btl, nation: "wales" }), "transactionTaxRules").source).toBe("assumption")
  })

  test.each(["btl", "hmo", "brr", "flip", "r2sa", "development"] as const)("%s builds without providers", (investmentType) => {
    const d = { ...btl, investmentType, arv: 260000 } as PropertyFormData
    const rows = ev(d)
    expect(rows.length).toBeGreaterThanOrEqual(3)
    for (const r of rows) expect(r.source).toBeTruthy()
  })

  test("confidence = share of non-assumption rows", () => {
    expect(dataConfidence([])).toMatchObject({ pct: 0, total: 0 })
    const rows = ev(btl)
    const c = dataConfidence(rows)
    expect(c.total).toBe(rows.length)
    expect(c.backed).toBe(rows.filter((r) => r.source !== "assumption").length)
  })

  test("BTL fixture evidence snapshot", () => {
    expect(ev(btl)).toMatchSnapshot()
  })
})
