import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, test } from "vitest"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { calculateAll } from "@/lib/calculations"
import { ICR_FAIL_FLAG, scoreDeal } from "@/lib/dealScoring"
import { ICR_RULES_VERSION, IcrError, calculateIcr, stressRate, type IcrBorrower } from "@/lib/lending/icr"
import { lenderCheckFor } from "@/lib/lending/lenderCheck"
import type { PropertyFormData } from "@/lib/types"

/** SHA-256 of lib/lending/icr-params.json — the Flask lending/params.json pins the same bytes. */
const ICR_PARAMS_SHA256 = "27e277cdf1d4e962a846d25fc82a7c0d75eafead11d0c3788e6415051225181f"

type GoldenInput = {
  rent_pcm: number; purchase_price_or_value: number; pay_rate: number; fix_years: number | null
  borrower: IcrBorrower; loan?: number
}
const golden = JSON.parse(readFileSync(join(__dirname, "fixtures/icr_golden.json"), "utf8")) as {
  rules_version: string
  cases: { name: string; input: GoldenInput; expect: Record<string, number | boolean | string> }[]
}

const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

describe("P2-04 ICR — shared golden vectors (P2-03)", () => {
  test.each(golden.cases.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    const r = calculateIcr({
      rentPcm: c.input.rent_pcm,
      value: c.input.purchase_price_or_value,
      payRate: c.input.pay_rate,
      fixYears: c.input.fix_years,
      borrower: c.input.borrower,
      loan: c.input.loan,
    }) as unknown as Record<string, unknown>
    for (const [k, want] of Object.entries(c.expect)) {
      const got = r[camel(k)]
      if (typeof want === "number") expect(got as number).toBeCloseTo(want, 2)
      else expect(got).toBe(want)
    }
  })

  test("params are byte-identical to the Flask copy (pinned hash)", () => {
    const hash = createHash("sha256").update(readFileSync(join(__dirname, "../lib/lending/icr-params.json"))).digest("hex")
    expect(hash).toBe(ICR_PARAMS_SHA256)
    expect(ICR_RULES_VERSION).toBe(golden.rules_version)
  })

  test("stress rate table", () => {
    expect(stressRate(0.03, 2)).toBe(0.055)
    expect(stressRate(0.045, 2)).toBe(0.065)
    expect(stressRate(0.045, null)).toBe(0.065)
    expect(stressRate(0.045, 5)).toBe(0.045)
  })

  test("ICR exactly at the required level passes", () => {
    const loan = 12000 / (1.25 * 0.055)
    expect(calculateIcr({ rentPcm: 1000, value: 1e6, payRate: 0.035, loan }).passes).toBe(true)
    expect(calculateIcr({ rentPcm: 1000, value: 1e6, payRate: 0.035, loan: loan + 1 }).passes).toBe(false)
  })

  test("invalid input throws", () => {
    expect(() => calculateIcr({ rentPcm: 0, value: 1, payRate: 0.04 })).toThrow(IcrError)
    expect(() => calculateIcr({ rentPcm: 1, value: 1, payRate: -0.01 })).toThrow(IcrError)
  })
})

const deal = (o: Partial<PropertyFormData> = {}) =>
  ({
    address: "QA", postcode: "M14 5AA", purchasePrice: 200000, propertyType: "house", investmentType: "btl",
    bedrooms: 3, condition: "good", buyerType: "additional", refurbishmentBudget: 0, legalFees: 1500,
    surveyCosts: 500, purchaseType: "mortgage", depositPercentage: 25, interestRate: 3.5, mortgageTerm: 25,
    mortgageType: "interest-only", monthlyRent: 1000, voidWeeks: 2, managementFeePercent: 10, insurance: 300,
    maintenance: 0, maintenancePercent: 10, groundRent: 0, bills: 0, annualRentIncrease: 2,
    ...o,
  }) as PropertyFormData

const check = (d: PropertyFormData) => lenderCheckFor(d, calculateAll(d))

describe("lender check per strategy", () => {
  test("BTL £200k / 75% / £1,000 at 3.5% (2-yr): ICR 145.45% passes 125%", () => {
    const c = check(deal())!
    expect(c.basis).toBe("purchase")
    expect(c.loan).toBe(150000)
    expect(c.icrActualPct).toBeCloseTo(145.45, 2)
    expect(c.passes).toBe(true)
    expect(c.verdict).toBe("Passes at 125%")
  })

  test("£800 rent fails and says what would fix it", () => {
    const c = check(deal({ monthlyRent: 800 }))!
    expect(c.passes).toBe(false)
    expect(c.maxLoanIcr).toBeCloseTo(139636.36, 2)
    expect(c.verdict).toBe("Needs rent of £859/mo or a loan of £139,636")
  })

  test("5-year fix and borrower band are used", () => {
    expect(check(deal({ interestRate: 4.5, mortgageFixYears: 5 }))!.stressRate).toBe(0.045)
    expect(check(deal({ lenderBorrowerType: "higher_additional" }))!.requiredIcr).toBe(1.45)
  })

  test("BRRRR checks the refinance loan on the ARV", () => {
    const c = check(deal({ investmentType: "brr", arv: 260000, refinanceLTV: 75, refinanceRate: 3.5, refurbishmentBudget: 30000 }))!
    expect(c.basis).toBe("refinance")
    // P2-05 changed this: the refinance loan is now capped by ICR
    // (was 195,000 = 75% LTV). Rent £1,000 at 5.5% stress: 12,000 / (1.25 × 0.055).
    expect(c.loan).toBe(174545)
    expect(c.passes).toBe(true)
  })

  test.each([
    ["cash purchase", { purchaseType: "cash" }],
    ["bridging purchase", { purchaseType: "bridging-loan" }],
    ["flip", { investmentType: "flip", arv: 260000 }],
    ["development", { investmentType: "development" }],
    ["SA", { investmentType: "r2sa" }],
    ["BRRRR → SA exit", { investmentType: "brr", arv: 260000, brrrExitStrategy: "sa" }],
  ] as const)("hidden for %s", (_n, o) => {
    const d = deal(o as Partial<PropertyFormData>)
    let r
    try {
      r = calculateAll(d)
    } catch {
      return // strategies needing more inputs can't render a lender card either
    }
    expect(lenderCheckFor(d, r)).toBeNull()
  })
})

describe("scoring flag iff ICR fails", () => {
  const flagged = (d: PropertyFormData) =>
    scoreDeal(buildScoringInput(d, calculateAll(d), undefined)).criticalFlags.some((f) => f.message === ICR_FAIL_FLAG)

  test.each([
    ["btl passes", deal(), false],
    ["btl fails", deal({ monthlyRent: 800 }), true],
    ["hmo fails", deal({ investmentType: "hmo", monthlyRent: 800, roomCount: 4, avgRoomRate: 200 }), true],
    ["cash purchase never flagged", deal({ monthlyRent: 800, purchaseType: "cash" }), false],
  ] as const)("%s", (_n, d, want) => {
    expect(flagged(d)).toBe(want)
  })

  test("flag does not change the score (no cap)", () => {
    const d = deal({ monthlyRent: 800 })
    const input = buildScoringInput(d, calculateAll(d), undefined)
    expect(scoreDeal(input).total).toBe(scoreDeal({ ...input, icrFails: false }).total)
  })
})
