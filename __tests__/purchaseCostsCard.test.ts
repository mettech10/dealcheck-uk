import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"
import { PurchaseCostsCard } from "@/components/analyse/purchase-costs-card"
import { calculateAll } from "@/lib/calculations"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

const render = (data: PropertyFormData) =>
  renderToStaticMarkup(React.createElement(PurchaseCostsCard, { data, results: calculateAll(data) }))
const btl = NON_BRIDGE_CASES.btlMortgage as PropertyFormData

describe("Purchase & finance costs card (P2-07)", () => {
  test("itemises fees and totals to capital required", () => {
    const data = { ...btl, productFee: 999, brokerFee: 500, valuationFee: 0, lenderLegalFees: 250 }
    const html = render(data)
    expect(html).toContain("Mortgage product fee")
    expect(html).toContain("£999")
    expect(html).toContain("Broker fee")
    expect(html).toContain("Lender legal fees")
    expect(html).not.toContain("Valuation fee") // £0 rows are hidden
    expect(html).toContain(`£${calculateAll(data).totalCapitalRequired.toLocaleString("en-GB")}`)
    expect(html).not.toContain("Other set-up costs")
  })

  test("fee added to loan is explained, not counted as cash", () => {
    const html = render({ ...btl, productFee: 999, feeAddedToLoan: true })
    expect(html).not.toContain("Mortgage product fee")
    expect(html).toContain("added to the loan")
  })

  test("renders nothing for a cash purchase", () => {
    expect(render(NON_BRIDGE_CASES.btlCash as PropertyFormData)).toBe("")
  })
})
