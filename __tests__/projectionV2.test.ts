/**
 * P3-03 projection v2: rate reset at fix expiry, horizon, sale costs, IRR.
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { investmentReturns, irr, monthlyMortgagePayment, outstandingBalance, projectYears, type ProjectionInput } from "@/lib/projection"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const base: ProjectionInput = {
  value0: 200000,
  annualIncome: 12000,
  rentLinkedCosts: 1200,
  otherCosts: 1000,
  loan: 150000,
  annualRate: 5,
  termYears: 25,
  mortgageType: "interest-only",
  rentGrowthPct: 0,
  costGrowthPct: 0,
  capitalGrowthPct: 3,
  capitalInvested: 60000,
}

describe("IRR golden vector", () => {
  // Hand computation:
  //   cash flow = 12,000 − 1,200 − 1,000 − 7,500 (IO 5% on £150k) = £2,300 a year
  //   value₅ = 200,000 × 1.03⁵ = £231,855
  //   sale costs = 1.5% × 231,855 + £1,500 = £4,978
  //   terminal = 231,855 − 4,978 − 150,000 = £76,877
  // IRR of [−60,000, 2,300, 2,300, 2,300, 2,300, 79,177] = 8.5735% (numpy.roots
  // of the NPV polynomial; numpy_financial.irr gives the same root).
  const VECTOR = [-60000, 2300, 2300, 2300, 2300, 79177]

  test("engine produces the hand-computed cash-flow vector", () => {
    const r = investmentReturns(projectYears(base), { capitalInvested: 60000 })!
    expect(r.cashflows).toEqual(VECTOR)
    expect(r.saleCosts).toBe(4978)
    expect(r.terminalValue).toBe(76877)
  })

  test("IRR matches the reference to 0.01pp", () => {
    expect(irr(VECTOR)! * 100).toBeCloseTo(8.5735, 2)
    expect(investmentReturns(projectYears(base), { capitalInvested: 60000 })!.irr).toBeCloseTo(8.57, 2)
  })

  test("equity multiple = (Σ cash flow + terminal) ÷ capital", () => {
    const r = investmentReturns(projectYears(base), { capitalInvested: 60000 })!
    expect(r.equityMultiple).toBe(Math.round(((2300 * 5 + 76877) / 60000) * 100) / 100)
  })

  test("IRR is null when it isn't defined", () => {
    expect(irr([-1000, -100, -100])).toBeNull()
    expect(irr([100])).toBeNull()
  })

  test("not selling: terminal is gross equity, no sale costs", () => {
    const r = investmentReturns(projectYears(base), { capitalInvested: 60000, sellAtEnd: false })!
    expect(r.saleCosts).toBe(0)
    expect(r.terminalValue).toBe(231855 - 150000)
  })
})

describe("Rate reset at fix expiry", () => {
  test("interest-only: payment changes from the end of the fix", () => {
    const ys = projectYears({ ...base, fixYears: 2, rateAfterFix: 6.5 })
    expect(ys.map((y) => y.annualMortgage)).toEqual([7500, 7500, 9750, 9750, 9750])
    expect(ys.map((y) => y.loanBalance)).toEqual([150000, 150000, 150000, 150000, 150000])
  })

  test("repayment: re-amortised over the remaining term at the new rate", () => {
    const input = { ...base, mortgageType: "repayment" as const, fixYears: 2, rateAfterFix: 6 }
    const ys = projectYears(input)
    const p1 = monthlyMortgagePayment(150000, 5, 25, "repayment")
    const balAtReset = outstandingBalance(150000, 5, p1, 24, "repayment")
    const p2 = monthlyMortgagePayment(balAtReset, 6, 23, "repayment")
    expect(ys[1].annualMortgage).toBe(Math.round(p1 * 12))
    expect(ys[2].annualMortgage).toBe(Math.round(p2 * 12))
    expect(ys[4].loanBalance).toBe(Math.round(outstandingBalance(balAtReset, 6, p2, 36, "repayment")))
  })

  test("no reset without a fix, or when the loan is carried as a fixed balance", () => {
    expect(projectYears(base)).toEqual(projectYears({ ...base, fixYears: 2 }))
    const bridged = projectYears({ ...base, fixedBalance: 155000, fixYears: 2, rateAfterFix: 9 })
    expect(new Set(bridged.map((y) => y.annualMortgage)).size).toBe(1)
  })
})

describe("Zero growth invariants", () => {
  const flat = { ...base, capitalGrowthPct: 0 }
  test("value, equity and cash flow stay flat; total return grows by the cash flow", () => {
    const ys = projectYears({ ...flat, years: 10 })
    for (const y of ys) {
      expect(y.propertyValue).toBe(200000)
      expect(y.equity).toBe(50000)
      expect(y.annualCashFlow).toBe(2300)
      expect(y.totalReturn).toBe(50000 - 60000 + 2300 * y.year)
    }
  })
  test("IRR with no growth and no sale costs equals the cash yield on the equity left in", () => {
    // Capital 50,000 in, £2,300 a year, 50,000 back → IRR 4.6%
    const r = investmentReturns(projectYears({ ...flat, capitalInvested: 50000 }), { capitalInvested: 50000, sellAtEnd: false })!
    expect(r.irr).toBeCloseTo(4.6, 2)
  })
})

describe("calculateAll wiring", () => {
  const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData

  test("defaults: 5 years, 2-year fix, reset at pay rate + 1pp, sell at end", () => {
    const p = calculateAll(btl).projection!
    expect(p.horizonYears).toBe(5)
    expect(p.fixYears).toBe(2)
    expect(p.rateAfterFix).toBe(Number(btl.interestRate) + 1)
    expect(p.sellAtEnd).toBe(true)
    expect(p.cashflows).toHaveLength(6)
  })

  test("horizon up to 25 years; fiveYearProjection stays the first five", () => {
    const r = calculateAll({ ...btl, projectionYears: 25 })
    expect(r.projection!.years).toHaveLength(25)
    expect(r.fiveYearProjection).toEqual(r.projection!.years.slice(0, 5))
    expect(calculateAll({ ...btl, projectionYears: 99 }).projection!.horizonYears).toBe(25)
  })

  test("variable rate and cash purchases have no reset", () => {
    expect(calculateAll({ ...btl, mortgageFixYears: "variable" }).projection!.fixYears).toBeNull()
    expect(calculateAll(NON_BRIDGE_CASES.btlCash as PropertyFormData).projection!.fixYears).toBeNull()
  })

  test("5-year fix resets after year 5 (outside a 5-year horizon)", () => {
    const ys = calculateAll({ ...btl, mortgageFixYears: 5 }).projection!.years
    expect(new Set(ys.map((y) => y.annualMortgage)).size).toBe(1)
  })

  test("explicit reset rate and sale costs are used", () => {
    const p = calculateAll({ ...btl, rateAfterFix: 7, saleCostsPct: 1, saleFixedCosts: 1000 }).projection!
    expect(p.rateAfterFix).toBe(7)
    const last = p.years[p.years.length - 1]
    expect(p.saleCosts).toBe(Math.round(last.propertyValue * 0.01 + 1000))
  })
})

describe("Form schema: blank projection inputs mean defaults", () => {
  test("blank strings parse to undefined, not 0", async () => {
    const { propertyFormSchema } = await import("@/lib/property-form-schema")
    const shape = (propertyFormSchema as unknown as { _def: { schema: { shape: Record<string, { safeParse: (v: unknown) => { success: boolean; data?: unknown } }> } } })._def.schema.shape
    for (const k of ["projectionYears", "rateAfterFix", "saleCostsPct", "saleFixedCosts"]) {
      const r = shape[k].safeParse("")
      expect(r.success, k).toBe(true)
      expect(r.data, k).toBeUndefined()
    }
    expect(shape.projectionYears.safeParse("10").data).toBe(10)
    expect(shape.projectionYears.safeParse("30").success).toBe(false)
  })
})
