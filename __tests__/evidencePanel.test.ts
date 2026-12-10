import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import { EvidencePanel } from "@/components/analyse/evidence-panel"
import type { Evidence } from "@/lib/evidence"

const rows: Evidence[] = [
  { field: "purchasePrice", label: "Purchase price", value: 200000, unit: "gbp", source: "user", asOf: "2026-12-09" },
  { field: "marketRent", label: "Market rent (listings)", value: null, unit: "gbp_pcm", source: "assumption", asOf: null, note: "No rental comparables loaded" },
  { field: "marketValue", label: "Market value", value: 205000, unit: "gbp", source: "land_registry", asOf: "2026-07-15", sampleSize: 3, range: { low: 195000, high: 215000 } },
]

test("evidence panel labels sources, flags assumptions and shows confidence", () => {
  const html = renderToStaticMarkup(React.createElement(EvidencePanel, { evidence: rows }))
  expect(html).toContain("Evidence")
  expect(html).toContain('data-source="assumption"')
  expect(html).toContain(">Assumption<")
  expect(html).toContain("HM Land Registry")
  expect(html).toContain("n=3")
  expect(html).toContain("£195,000–£215,000")
  expect(html).toContain('aria-valuenow="67"')
  expect(html).toContain("Not available")
})

test("renders nothing with no evidence", () => {
  expect(renderToStaticMarkup(React.createElement(EvidencePanel, { evidence: [] }))).toBe("")
})
