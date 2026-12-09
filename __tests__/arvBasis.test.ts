import { describe, expect, test } from "vitest"
import { ARV_ASSUMED_BADGE, ARV_ASSUMED_FLAG, effectiveArvBasis } from "@/lib/arvBasis"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal } from "@/lib/dealScoring"
import { arvBasisFor } from "@/components/analyse/strategy-switcher"
import type { PropertyFormData } from "@/lib/types"

function deal(o: Partial<PropertyFormData>): PropertyFormData {
  return {
    address: "QA", postcode: "M14 5AA", purchasePrice: 200000, propertyType: "house",
    investmentType: "flip", bedrooms: 3, condition: "cosmetic", buyerType: "additional",
    refurbishmentBudget: 30000, legalFees: 1500, surveyCosts: 500, purchaseType: "mortgage",
    depositPercentage: 25, interestRate: 5, mortgageTerm: 25, mortgageType: "interest-only",
    monthlyRent: 950, voidWeeks: 2, managementFeePercent: 10, insurance: 300, maintenance: 0,
    maintenancePercent: 10, groundRent: 0, bills: 0, annualRentIncrease: 2, refinanceLTV: 75,
    ...o,
  } as PropertyFormData
}

function score(d: PropertyFormData) {
  return scoreDeal(buildScoringInput(d, calculateAll(d), undefined))
}

const hasFlag = (d: PropertyFormData) =>
  score(d).criticalFlags.some((f) => f.type === "arv_assumed" && f.message === ARV_ASSUMED_FLAG)

describe("P1-11 ARV assumed — score flag iff arvBasis === 'assumed'", () => {
  const cases: Array<[string, Partial<PropertyFormData>, boolean]> = [
    ["no ARV", { arv: undefined }, true],
    ["accepted estimate", { arv: 260000, arvBasis: "assumed" }, true],
    ["comparables", { arv: 260000, arvBasis: "comparables" }, false],
    ["surveyor", { arv: 260000, arvBasis: "surveyor" }, false],
    ["manual", { arv: 260000, arvBasis: "manual" }, false],
  ]
  for (const strategy of ["flip", "brr"] as const) {
    test.each(cases)(`${strategy}: %s → flag %s`, (_n, o, expected) => {
      const d = deal({ investmentType: strategy, ...o })
      expect(effectiveArvBasis(d) === "assumed").toBe(expected)
      expect(hasFlag(d)).toBe(expected)
    })
  }

  test("the flag does not change the score (not a cap)", () => {
    const user = score(deal({ arv: 260000, arvBasis: "manual" }))
    const assumed = score(deal({ arv: 260000, arvBasis: "assumed" }))
    expect(assumed.total).toBe(user.total)
  })

  test("non-ARV strategies are never flagged", () => {
    expect(hasFlag(deal({ investmentType: "btl", arv: undefined, arvBasis: "assumed" }))).toBe(false)
  })

  test("badge copy", () => {
    expect(ARV_ASSUMED_BADGE).toBe("ARV assumed — add comparables")
  })
})

describe("strategy switcher ARV basis", () => {
  test("only an accepted estimate or an empty field is assumed", () => {
    expect(arvBasisFor("assumed", {})).toBe("assumed")
    expect(arvBasisFor(null, {})).toBe("assumed")
    expect(arvBasisFor("comparables", {})).toBe("comparables")
    expect(arvBasisFor("user", { arvBasis: "comparables" })).toBe("manual")
    expect(arvBasisFor("existing", { arvBasis: "surveyor" })).toBe("surveyor")
    expect(arvBasisFor("existing", {})).toBe("manual")
  })
})
