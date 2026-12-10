/**
 * P3-04 post-tax view. Rates verified on gov.uk on 9 Dec 2026:
 * - 2026-27: 20/40/45%, Section 24 reduction at 20% (gov.uk/income-tax-rates;
 *   "Tax relief for residential landlords: how it's worked out").
 * - From 6 April 2027: property income 22/42/47% and finance cost relief at
 *   the property basic rate, 22% (HMRC technical note "Income Tax: Changes to
 *   tax rates for property, savings and dividend income", 27 Nov 2025).
 * - Corporation tax 19% to £50k, 25% from £250k, marginal relief 3/200.
 */
import { describe, expect, test } from "vitest"
import { postTax, postTaxAsOf, taxYearFor, type PostTaxInput } from "@/lib/postTax"
import { calculateAll } from "@/lib/calculations"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const brief: PostTaxInput = {
  annualRent: 12000,
  allowableCosts: 2000,
  financeCosts: 6000,
  preTaxCashFlow: 12000 - 2000 - 6000,
  ownership: "personal",
  band: "higher",
}

describe("Brief example: £12k rent, £2k costs, £6k interest, higher rate", () => {
  test("2026-27: taxable £10,000 → £4,000 − £1,200 credit = £2,800", () => {
    const y = postTaxAsOf(brief, "2026-12-09")
    expect(y.taxYear).toBe("2026-27")
    expect(y.taxableProfit).toBe(10000)
    expect(y.grossTax).toBe(4000)
    expect(y.financeCostCredit).toBe(1200)
    expect(y.taxDue).toBe(2800)
    expect(y.postTaxCashFlow).toBe(4000 - 2800)
  })

  test("2027-28: £4,200 − £1,320 (relief at 22%, per gov.uk) = £2,880", () => {
    // The brief's £3,000 assumed the relief stays at 20%; gov.uk says the
    // reduction moves to the property basic rate (22%) from 6 April 2027.
    const y = postTaxAsOf(brief, "2027-04-06")
    expect(y.taxYear).toBe("2027-28")
    expect(y.grossTax).toBe(4200)
    expect(y.financeCostCredit).toBe(1320)
    expect(y.taxDue).toBe(2880)
  })

  test("the day before 6 April 2027 is still 2026-27; later years use 2027-28", () => {
    expect(taxYearFor("2027-04-05").tax_year).toBe("2026-27")
    expect(taxYearFor("2031-01-01").tax_year).toBe("2027-28")
    expect(taxYearFor("2020-01-01").tax_year).toBe("2026-27")
  })
})

describe("Personal", () => {
  test("basic rate: credit cancels tax on the interest", () => {
    const y = postTaxAsOf({ ...brief, band: "basic" }, "2026-12-09")
    expect(y.grossTax).toBe(2000)
    expect(y.taxDue).toBe(2000 - 1200)
  })

  test("zero-tax floor: credit never creates a refund", () => {
    const y = postTaxAsOf({ ...brief, annualRent: 3000, allowableCosts: 2000, band: "basic" }, "2026-12-09")
    expect(y.taxableProfit).toBe(1000)
    // credit = 20% × min(6,000, 1,000) = 200 = gross tax → 0 due
    expect(y.taxDue).toBe(0)
    expect(y.postTaxCashFlow).toBe(y.preTaxCashFlow)
  })

  test("loss-making: no taxable profit, no tax", () => {
    const y = postTaxAsOf({ ...brief, annualRent: 1000 }, "2026-12-09")
    expect(y.taxableProfit).toBe(0)
    expect(y.taxDue).toBe(0)
  })

  test("additional rate 2027-28", () => {
    const y = postTaxAsOf({ ...brief, band: "additional" }, "2027-06-01")
    expect(y.taxDue).toBe(4700 - 1320)
  })
})

describe("Limited company", () => {
  test("small profits: 19% on profit after interest", () => {
    const y = postTaxAsOf({ ...brief, ownership: "limited_company" }, "2026-12-09")
    expect(y.taxableProfit).toBe(4000)
    expect(y.taxDue).toBe(760)
    expect(y.postTaxCashFlow).toBe(4000 - 760)
    expect(y.financeCostCredit).toBe(0)
  })

  test("marginal relief between £50k and £250k", () => {
    const y = postTaxAsOf({ ...brief, ownership: "limited_company", annualRent: 108000 }, "2026-12-09")
    // profit 100,000: 25% × 100,000 − (250,000 − 100,000) × 3/200 = 25,000 − 2,250
    expect(y.taxDue).toBe(22750)
  })

  test("a loss pays no corporation tax", () => {
    expect(postTaxAsOf({ ...brief, ownership: "limited_company", annualRent: 5000 }, "2026-12-09").taxDue).toBe(0)
  })
})

describe("calculateAll wiring", () => {
  const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData

  test("both tax years, personal basic by default", () => {
    const r = calculateAll(btl).postTax!
    expect(r.years.map((y) => y.taxYear)).toEqual(["2026-27", "2027-28"])
    expect(r.years[0]).toMatchObject({ ownership: "personal", band: "basic" })
  })

  test("interest-only: finance costs are the full payment; repayment: interest only", () => {
    const io = calculateAll({ ...btl, taxBand: "higher" })
    const y = io.postTax!.years[0]
    // £150k IO at 5% = £7,500 interest; credit = 20% × min(7,500, taxable)
    expect(y.financeCostCredit).toBeCloseTo(0.2 * Math.min(7500, y.taxableProfit), 2)

    const rep = calculateAll({ ...btl, mortgageType: "repayment", taxBand: "higher" })
    const yr = rep.postTax!.years[0]
    // Year-1 interest on £150k over 25y at 5% is below the full £10.5k payment
    expect(yr.financeCostCredit).toBeLessThan(0.2 * rep.annualMortgageCost)
    expect(yr.preTaxCashFlow).toBe(rep.annualCashFlow)
  })

  test("company purchaser defaults to limited-company ownership", () => {
    expect(calculateAll({ ...btl, purchaser: "company" }).postTax!.years[0].ownership).toBe("limited_company")
    expect(calculateAll({ ...btl, purchaser: "company", ownership: "personal" }).postTax!.years[0].ownership).toBe("personal")
  })

  test("cash purchase has no finance credit", () => {
    const r = calculateAll(NON_BRIDGE_CASES.btlCash as PropertyFormData).postTax!
    expect(r.years[0].financeCostCredit).toBe(0)
  })

  test("all years carry gov.uk sources", () => {
    for (const y of postTax(brief).years) for (const s of y.sources) expect(s).toMatch(/^https:\/\/www\.gov\.uk\//)
  })
})

describe("Post-tax card", () => {
  test("defaults to post-tax for the current tax year with workings and gov.uk links", async () => {
    const React = (await import("react")).default
    const { renderToStaticMarkup } = await import("react-dom/server")
    const { PostTaxCard } = await import("@/components/analyse/post-tax-card")
    const html = renderToStaticMarkup(React.createElement(PostTaxCard, { postTax: postTax(brief), today: "2026-12-09" }))
    expect(html).toContain("Post-tax")
    expect(html).toContain("£1,200") // post-tax cash flow 4,000 − 2,800
    expect(html).toContain("Finance cost credit (20% of interest)")
    expect(html).toContain("not tax advice")
    expect(html).toContain('href="https://www.gov.uk/income-tax-rates"')
    const html28 = renderToStaticMarkup(React.createElement(PostTaxCard, { postTax: postTax(brief), today: "2027-05-01" }))
    expect(html28).toContain("Finance cost credit (22% of interest)")
  })
})
