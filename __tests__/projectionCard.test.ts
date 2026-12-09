import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import { FiveYearProjectionCard } from "@/components/analyse/result-sections"
import { calculateAll } from "@/lib/calculations"
import type { PropertyFormData } from "@/lib/types"
import { NON_BRIDGE_CASES } from "./fixtures/nonBridgeCases"

test("projection card shows horizon, IRR, equity multiple and the rate reset (P3-03)", () => {
  const r = calculateAll({ ...(NON_BRIDGE_CASES.btlMortgage as PropertyFormData), projectionYears: 10 })
  const html = renderToStaticMarkup(
    React.createElement(FiveYearProjectionCard, { projection: r.fiveYearProjection, summary: r.projection }),
  )
  expect(html).toContain("10-Year Projection")
  expect(html).toContain("IRR")
  expect(html).toContain("Equity multiple")
  expect(html).toContain("Net sale proceeds")
  expect(html).toContain(`Rate resets to ${r.projection!.rateAfterFix}%`)
  expect(html).toContain("Y10")
})
