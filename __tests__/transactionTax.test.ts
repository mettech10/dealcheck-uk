import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, test } from "vitest"
import { calculateAll, calculateSDLT } from "@/lib/calculations"
import { lookupNation, nationFromCountry, normalisePostcode } from "@/lib/tax/nation"
import {
  RULES_VERSION,
  TransactionTaxError,
  calculateTransactionTax,
  type Nation,
  type TaxBuyer,
} from "@/lib/tax/transactionTax"
import type { PropertyFormData } from "@/lib/types"

const golden = JSON.parse(readFileSync(join(__dirname, "fixtures/tax_golden.json"), "utf8")) as {
  rules_version: string
  as_of: string
  cases: { name: string; price: number; nation: Nation; buyer: TaxBuyer; tax: number }[]
}
const AS_OF = new Date(`${golden.as_of}T12:00:00Z`)

/**
 * SHA-256 of lib/tax/params-2026-27.json. metusa-deal-analyzer pins the same
 * hash for tax_rules/params/2026-27.json, so a change to either copy fails a
 * test until both files (and both pins) are updated together.
 */
const PARAMS_SHA256 = "4fe10ade9c894967078a951a6f31b7e5d2e3060f46960b53e7935e3cf6f85a54"

describe("P2-02 transaction tax — shared golden vectors", () => {
  test.each(golden.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const r = calculateTransactionTax(c.price, c.nation, c.buyer, AS_OF)
    expect(r.tax).toBeCloseTo(c.tax, 2)
    expect(r.rules_version).toBe(golden.rules_version)
    expect(r.breakdown.reduce((a, b) => a + b.amount, 0)).toBeCloseTo(r.tax, 2)
  })

  test("params file is byte-identical to the Flask copy (pinned hash)", () => {
    const hash = createHash("sha256").update(readFileSync(join(__dirname, "../lib/tax/params-2026-27.json"))).digest("hex")
    expect(hash).toBe(PARAMS_SHA256)
    expect(RULES_VERSION).toBe(golden.rules_version)
  })
})

describe("calculateSDLT wrapper", () => {
  test("defaults to England SDLT with the old shape", () => {
    const r = calculateSDLT(215000, "additional")
    expect(r.total).toBe(12550)
    expect(r.taxName).toBe("SDLT")
    expect(r.breakdown.every((b) => b.tax > 0)).toBe(true)
  })

  test("Scotland → LBTT + ADS, Wales → LTT", () => {
    expect(calculateSDLT(215000, "additional", "residential", { nation: "scotland" })).toMatchObject({ total: 18600, taxName: "LBTT + ADS" })
    expect(calculateSDLT(215000, "additional", "residential", { nation: "wales" })).toMatchObject({ total: 11975, taxName: "LTT" })
  })

  test("non-resident toggle adds 2pp in England", () => {
    const base = calculateSDLT(215000, "additional").total
    const nonRes = calculateSDLT(215000, "additional", "residential", { ukResident: false }).total
    expect(nonRes - base).toBe(215000 * 0.02)
  })

  test("company: higher rates by default, 17% only without relief", () => {
    expect(calculateSDLT(400000, "standard", "residential", { purchaser: "company" }).total).toBe(30000)
    expect(calculateSDLT(600000, "standard", "residential", { purchaser: "company", companyRelief17pc: false }).total).toBe(102000)
  })

  test("non-residential outside England falls back to SDLT bands with a note", () => {
    const r = calculateSDLT(275000, "standard", "non-residential", { nation: "scotland" })
    expect(r.total).toBe(3250)
    expect(r.notes[0]).toMatch(/not modelled/)
  })
})

describe("engine uses the nation on the form", () => {
  const deal = (o: Partial<PropertyFormData>) =>
    ({
      address: "QA", postcode: "EH1 1AA", purchasePrice: 215000, propertyType: "flat", investmentType: "btl",
      bedrooms: 2, condition: "good", buyerType: "additional", refurbishmentBudget: 0, legalFees: 1500,
      surveyCosts: 500, purchaseType: "mortgage", depositPercentage: 25, interestRate: 5, mortgageTerm: 25,
      mortgageType: "interest-only", monthlyRent: 1000, voidWeeks: 2, managementFeePercent: 10, insurance: 300,
      maintenance: 0, maintenancePercent: 10, groundRent: 0, bills: 0, annualRentIncrease: 2,
      ...o,
    }) as PropertyFormData

  test("EH postcode with nation=scotland shows LBTT + ADS", () => {
    const r = calculateAll(deal({ nation: "scotland" }))
    expect(r.sdltAmount).toBe(18600)
    expect(r.sdltTaxName).toBe("LBTT + ADS")
  })

  test("CF postcode with nation=wales shows LTT", () => {
    const r = calculateAll(deal({ postcode: "CF10 1AA", nation: "wales" }))
    expect(r.sdltAmount).toBe(11975)
    expect(r.sdltTaxName).toBe("LTT")
  })

  test("no nation → England, unchanged", () => {
    const r = calculateAll(deal({ postcode: "M14 5AA" }))
    expect(r.sdltAmount).toBe(12550)
    expect(r.sdltTaxName).toBe("SDLT")
  })

  test("flip and BRRRR carry the tax name too", () => {
    expect(calculateAll(deal({ investmentType: "flip", arv: 280000, nation: "wales" })).sdltTaxName).toBe("LTT")
    expect(calculateAll(deal({ investmentType: "brr", arv: 280000, nation: "scotland" })).sdltTaxName).toBe("LBTT + ADS")
  })
})

describe("nation from postcode", () => {
  const fakeFetch = (country: string | null, ok = true) =>
    (async () => ({ ok, json: async () => ({ result: country ? { country } : null }) })) as unknown as typeof fetch

  test("uses postcodes.io country, not the outward code", async () => {
    expect(await lookupNation("TD15 1BB", fakeFetch("England"))).toBe("england")
    expect(await lookupNation("EH1 1AB", fakeFetch("Scotland"))).toBe("scotland")
    expect(await lookupNation("CF10 1AB", fakeFetch("Wales"))).toBe("wales")
    expect(await lookupNation("BT1 1AB", fakeFetch("Northern Ireland"))).toBe("england")
  })

  test("invalid postcode or failed lookup → null (form asks the user)", async () => {
    expect(await lookupNation("nope", fakeFetch("England"))).toBeNull()
    expect(await lookupNation("ZZ1 1ZZ", fakeFetch(null, false))).toBeNull()
    const boom = (async () => { throw new Error("down") }) as unknown as typeof fetch
    expect(await lookupNation("ZZ2 2ZZ", boom)).toBeNull()
  })

  test("helpers", () => {
    expect(normalisePostcode(" eh1 1aa ")).toBe("EH11AA")
    expect(nationFromCountry("Wales")).toBe("wales")
    expect(nationFromCountry("France")).toBeNull()
  })
})

describe("errors", () => {
  test("bad input throws TransactionTaxError", () => {
    expect(() => calculateTransactionTax(1, "france" as Nation, {}, AS_OF)).toThrow(TransactionTaxError)
    expect(() => calculateTransactionTax(-1, "england", {}, AS_OF)).toThrow(TransactionTaxError)
    expect(() => calculateTransactionTax(1, "england", {}, new Date("2020-01-01"))).toThrow(TransactionTaxError)
  })
})
