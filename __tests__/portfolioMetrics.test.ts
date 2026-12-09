import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import {
  formatPct,
  parsePortfolioPrefill,
  portfolioMetrics,
  portfolioTotals,
  type PortfolioFinance,
} from "@/lib/portfolio-metrics"
import type { PropertyFormData } from "@/lib/types"

const base: PortfolioFinance = {
  purchase_price: 200000,
  current_value: 250000,
  outstanding_mortgage: 150000,
  monthly_rent: 1000,
  monthly_mortgage: 625,
  monthly_expenses: 200,
}

describe("portfolio metrics", () => {
  test("normal property: each basis is explicit", () => {
    const m = portfolioMetrics(base)
    expect(m.grossYieldOnCost).toBe(6) // 12,000 / 200,000
    expect(m.grossYieldOnValue).toBe(4.8) // 12,000 / 250,000
    expect(m.netYieldOnCost).toBe(4.8) // (12,000 − 2,400) / 200,000
    expect(m.yieldAfterFinanceOnValue).toBe(0.84) // 175 × 12 / 250,000
    expect(m.ltv).toBe(60)
    expect(m.equity).toBe(100000)
    expect(m.monthlyCashflow).toBe(175)
    expect(m.equityGainPct).toBe(25)
  })

  test("zero value: value-based ratios are null (shown as —), never NaN/Infinity", () => {
    const m = portfolioMetrics({ ...base, current_value: 0 })
    expect(m.grossYieldOnValue).toBeNull()
    expect(m.yieldAfterFinanceOnValue).toBeNull()
    expect(m.ltv).toBeNull()
    expect(m.grossYieldOnCost).toBe(6)
    expect(formatPct(m.ltv)).toBe("—")
  })

  test("zero purchase price: cost-based ratios are null", () => {
    const m = portfolioMetrics({ ...base, purchase_price: 0 })
    expect(m.grossYieldOnCost).toBeNull()
    expect(m.netYieldOnCost).toBeNull()
    expect(m.equityGainPct).toBeNull()
  })

  test("zero loan: LTV 0, equity = value", () => {
    const m = portfolioMetrics({ ...base, outstanding_mortgage: 0, monthly_mortgage: 0 })
    expect(m.ltv).toBe(0)
    expect(m.equity).toBe(250000)
  })

  test("negative equity is reported, not clamped", () => {
    const m = portfolioMetrics({ ...base, current_value: 140000 })
    expect(m.equity).toBe(-10000)
    expect(m.ltv).toBeCloseTo(107.14, 2)
  })

  test("garbage inputs never produce NaN", () => {
    const m = portfolioMetrics({ ...base, monthly_rent: Number.NaN, current_value: "x" as unknown as number })
    for (const v of Object.values(m)) expect(v === null || Number.isFinite(v)).toBe(true)
  })

  test("totals: empty portfolio has no ratios", () => {
    const t = portfolioTotals([])
    expect(t.grossYieldOnCost).toBeNull()
    expect(t.ltv).toBeNull()
    expect(t.totalEquity).toBe(0)
  })

  test("totals: weighted by cost / value", () => {
    const t = portfolioTotals([base, { ...base, purchase_price: 100000, current_value: 150000, monthly_rent: 800 }])
    expect(t.grossYieldOnCost).toBe(pctOf((1000 + 800) * 12, 300000))
    expect(t.grossYieldOnValue).toBe(pctOf((1000 + 800) * 12, 400000))
  })

  test("a property added from a saved deal shows the analyser's gross yield", () => {
    const deal = {
      address: "QA", postcode: "M14 5AA", investmentType: "btl", purchasePrice: 185000,
      buyerType: "additional", purchaseType: "mortgage", depositPercentage: 25, interestRate: 5,
      mortgageTerm: 25, mortgageType: "interest-only", monthlyRent: 950, voidWeeks: 2,
      managementFeePercent: 10, maintenancePercent: 10, maintenance: 0, insurance: 300,
      groundRent: 0, bills: 0, refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500,
      annualRentIncrease: 2,
    } as PropertyFormData
    const r = calculateAll(deal)
    // Same fields the analyser's "Add to portfolio" link sends.
    const prefill = parsePortfolioPrefill(JSON.stringify({
      purchase_price: deal.purchasePrice,
      current_value: deal.purchasePrice,
      outstanding_mortgage: r.mortgageAmount,
      monthly_rent: deal.monthlyRent,
      monthly_mortgage: Math.round(r.monthlyMortgagePayment),
      monthly_expenses: Math.round(r.monthlyRunningCosts),
    }))!
    const m = portfolioMetrics(prefill as unknown as PortfolioFinance)
    expect(m.grossYieldOnCost).toBe(Math.round(r.grossYield * 100) / 100)
  })

  test("prefill parser drops unknown keys and bad values", () => {
    expect(parsePortfolioPrefill("not json")).toBeNull()
    expect(parsePortfolioPrefill(JSON.stringify({ purchase_price: -5, evil: "x", address: "1 High St" })))
      .toEqual({ address: "1 High St" })
  })
})

function pctOf(a: number, b: number) {
  return Math.round((a / b) * 10000) / 100
}
