import React from "react"
import { describe, expect, test } from "vitest"
import { renderToBuffer } from "@react-pdf/renderer"
import pdfParse from "pdf-parse/lib/pdf-parse.js"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { DealPackageDocument, type DealPackageInput } from "@/lib/pdf/deal-package"
import {
  assumptionRows,
  coverBand,
  evidenceRows,
  londonDate,
  rulesVersionRows,
  sensitivityTable,
  sourceLabel,
} from "@/lib/pdf/packContent"
import { bandFromTotal, verdictFromScore } from "@/lib/score-bands"
import type { PropertyFormData } from "@/lib/types"

const base = {
  address: "12 Test Road", postcode: "M14 5AA", propertyType: "house", propertyTypeDetail: "terraced",
  bedrooms: 3, condition: "good", purchasePrice: 200000, buyerType: "additional",
  purchaseType: "mortgage", depositPercentage: 25, interestRate: 5, mortgageTerm: 25,
  mortgageType: "interest-only", monthlyRent: 1000, voidWeeks: 2, managementFeePercent: 10,
  maintenancePercent: 10, maintenance: 0, insurance: 300, groundRent: 0, bills: 0,
  refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500, annualRentIncrease: 2,
}

const STRATEGIES: Record<string, PropertyFormData> = {
  btl: { ...base, investmentType: "btl" } as unknown as PropertyFormData,
  hmo: { ...base, investmentType: "hmo", bedrooms: 5, roomCount: 5, avgRoomRate: 550, monthlyRent: 2750, bills: 600 } as unknown as PropertyFormData,
  brr: {
    ...base, investmentType: "brr", purchaseType: "bridging-loan", refurbishmentBudget: 30000, arv: 280000,
    arvBasis: "comparables", bridgingLTV: 70, bridgingMonthlyRate: 0.8, bridgingTermMonths: 6,
    refinanceLTV: 75, refinanceRate: 5.5, refinanceTermYears: 25, refurbHoldingMonths: 3,
  } as unknown as PropertyFormData,
  flip: {
    ...base, investmentType: "flip", purchaseType: "cash", refurbishmentBudget: 35000, arv: 285000,
    arvBasis: "comparables", flipHoldingMonths: 6, flipAgentFeePercent: 1.5, flipSaleLegalFees: 1200,
  } as unknown as PropertyFormData,
  r2sa: {
    ...base, investmentType: "r2sa", saOwnershipType: "own", saNightlyRate: 120, saOccupancyRate: 70,
    saAvgStayLengthNights: 2, saCleaningCostPerStay: 60, saPlatformFeePercent: 15,
    saUtilitiesMonthly: 200, saInsuranceAnnual: 800, saManagementFeePercent: 20, saMaintenancePercent: 5,
  } as unknown as PropertyFormData,
  development: {
    ...base, investmentType: "development", purchaseType: "cash", purchasePrice: 350000, sdltRateType: "residential",
    devUnitMix: [{ unitType: "3-bed-house", numberOfUnits: 4, avgSizeM2: 90, salePricePerUnit: 320000 }],
    devBuildCostPerM2: 1700, devContingencyPercent: 10, devArchitectPercent: 6, devFinanceLTC: 65,
    devFinanceRate: 8.5, devFinanceTermMonths: 18, devFinanceDay1Percent: 50, devSalesAgentPercent: 1.5,
    devCILRatePerM2: 80, devS106PerUnit: 5000,
  } as unknown as PropertyFormData,
}

// 23:30 UTC on 31 July is 00:30 on 1 August in UK summer time.
const GENERATED_AT = "2026-07-31T23:30:00.000Z"

function inputFor(data: PropertyFormData): DealPackageInput {
  const results = calculateAll(data)
  return {
    data,
    results,
    backendData: null,
    scoreResult: scoreDeal(buildScoringInput(data, results, undefined)),
    evidence: {
      rentalSummary: { averageRent: 1025, minRent: 900, maxRent: 1150, count: 7 },
      soldComps: [{ address: "1 Comp St", price: 205000, source: "Land Registry" }],
      soldAverage: 205000,
      article4: { status: "none", councils: ["Manchester"] },
    },
    meta: { reportId: "TEST1234", generatedAt: GENERATED_AT, preparedFor: null },
  }
}

const flat = (t: string) => t.replace(/\s+/g, " ")
/** Letter-spaced headings extract as "D I S C L A I M E R"; compare without spaces too. */
const has = (text: string, needle: string) =>
  text.includes(needle) || text.replace(/\s+/g, "").includes(needle.replace(/\s+/g, ""))

async function pdfText(input: DealPackageInput): Promise<{ text: string; pages: number }> {
  const el = React.createElement(DealPackageDocument, { input }) as unknown as Parameters<typeof renderToBuffer>[0]
  const buf = await renderToBuffer(el)
  const parsed = await pdfParse(buf)
  return { text: flat(parsed.text), pages: parsed.numpages }
}

describe.each(Object.entries(STRATEGIES))("%s deal pack", (strategy, data) => {
  test("contains the investor-pack pages and on-screen numbers", async () => {
    const input = inputFor(data)
    const { text, pages } = await pdfText(input)

    for (const heading of ["Sensitivities", "Evidence & Sources", "Assumptions", "Rules Versions", "DISCLAIMER"]) {
      expect(has(text, heading), `${strategy}: ${heading}`).toBe(true)
    }
    expect(pages).toBeGreaterThanOrEqual(10)

    // Cover: band and verdict from the one score scale; UK date.
    const score = input.scoreResult.total
    expect(text).toContain(bandFromTotal(score).label)
    expect(text).toContain(`Verdict: ${verdictFromScore(score)}`)
    expect(text).toContain("Generated 1 August 2026")
    expect(text).toContain("12 Test Road")

    // Sensitivity base case equals the results page figure; every scenario row is printed.
    const table = sensitivityTable(data, input.results)
    expect(table.rows.length).toBeGreaterThan(1)
    for (const r of table.rows) {
      expect(text, `${strategy}: ${r.scenario}`).toContain(r.scenario)
      expect(text, `${strategy}: ${r.display}`).toContain(r.display)
    }

    // Every assumption and rules row is printed.
    for (const r of assumptionRows(data).slice(0, 12)) expect(text).toContain(r.label)
    for (const r of rulesVersionRows(data)) expect(text).toContain(r.checked === "—" ? "Deal score bands" : r.checked)
    // Source URLs print as short link labels, never hyphen-broken URLs.
    expect(text).toContain("gov.uk · residential property rates")
    expect(text).not.toMatch(/res- idential/)
  }, 30_000)
})

describe("pack content", () => {
  test("base case is exactly the on-screen figure for each strategy", () => {
    const r = calculateAll(STRATEGIES.btl)
    expect(sensitivityTable(STRATEGIES.btl, r).rows[0].value).toBe(r.monthlyCashFlow)
    const f = calculateAll(STRATEGIES.flip)
    expect(sensitivityTable(STRATEGIES.flip, f).rows[0].value).toBe(f.flipNetProfit)
    const d = calculateAll(STRATEGIES.development)
    expect(sensitivityTable(STRATEGIES.development, d).rows[0].value).toBe(d.development?.grossProfit)
    const b = calculateAll(STRATEGIES.brr)
    expect(sensitivityTable(STRATEGIES.brr, b).rows[0].value).toBe(b.moneyLeftInDeal)
  })

  test("each scenario equals a direct recalculation", () => {
    const data = STRATEGIES.btl
    const rows = sensitivityTable(data, calculateAll(data)).rows
    const byName = Object.fromEntries(rows.map((r) => [r.scenario, r.value]))
    expect(byName["Interest rate +2pp"]).toBe(calculateAll({ ...data, interestRate: 7 }).monthlyCashFlow)
    expect(byName["Rent -10%"]).toBe(calculateAll({ ...data, monthlyRent: 900 }).monthlyCashFlow)
    expect(byName["Voids 8 weeks a year"]).toBe(calculateAll({ ...data, voidWeeks: 8 }).monthlyCashFlow)
    expect(byName["Interest rate +2pp"]).toBeLessThan(byName["Base case (as on screen)"])
  })

  test("cash purchases skip rate scenarios", () => {
    const cash = { ...STRATEGIES.btl, purchaseType: "cash" } as PropertyFormData
    const names = sensitivityTable(cash, calculateAll(cash)).rows.map((r) => r.scenario)
    expect(names.some((n) => n.startsWith("Interest rate"))).toBe(false)
  })

  test("blank inputs show the engine default, marked Default", () => {
    const data = { ...STRATEGIES.btl, capitalGrowthRate: undefined, nation: undefined } as PropertyFormData
    const rows = assumptionRows(data)
    expect(rows.find((r) => r.label === "Capital growth")).toEqual({ group: "Letting", label: "Capital growth", value: "4%", basis: "default" })
    expect(rows.find((r) => r.label === "Nation (transaction tax)")?.basis).toBe("default")
    expect(rows.find((r) => r.label === "Purchase price")).toMatchObject({ value: "£200,000", basis: "entered" })
  })

  test("development lists the unit mix", () => {
    expect(assumptionRows(STRATEGIES.development).some((r) => r.group === "Unit mix" && r.value.includes("£320,000"))).toBe(true)
  })

  test("rules versions name the tax, ICR and personal tax sources", () => {
    const btl = rulesVersionRows(STRATEGIES.btl)
    expect(btl[0].rule).toContain("SDLT")
    expect(btl[0].source).toMatch(/^https:\/\/www\.gov\.uk\//)
    expect(btl.some((r) => r.rule.includes("ICR") && r.source.includes("bankofengland.co.uk"))).toBe(true)
    expect(rulesVersionRows(STRATEGIES.flip).some((r) => r.rule.includes("Income Tax"))).toBe(true)
    const wales = rulesVersionRows({ ...STRATEGIES.btl, nation: "wales" } as PropertyFormData)
    expect(wales[0].rule).toContain("not yet verified")
  })

  test("evidence rows say where each figure came from, and flag gaps", () => {
    const data = STRATEGIES.btl
    const rows = evidenceRows(data, calculateAll(data), null, null)
    expect(rows.find((r) => r.item === "Local rental listings")?.basis).toBe("Not available")
    expect(rows.find((r) => r.item === "Article 4 direction")?.basis).toBe("Not available")
    const assumed = evidenceRows({ ...STRATEGIES.flip, arvBasis: "assumed" } as PropertyFormData, calculateAll(STRATEGIES.flip), null)
    expect(assumed.find((r) => r.item === "After-repair value")?.basis).toBe("Assumed")
  })

  test("source labels are short and readable", () => {
    expect(sourceLabel("https://www.gov.uk/stamp-duty-land-tax/residential-property-rates")).toBe("gov.uk · residential property rates")
    expect(sourceLabel("Metalyzi scoring")).toBe("Metalyzi scoring")
  })

  test("dates are UK time; cover band uses the score scale", () => {
    expect(londonDate("2026-07-31T23:30:00Z")).toBe("1 August 2026")
    expect(londonDate("2026-12-09T23:30:00Z")).toBe("9 December 2026")
    expect(londonDate("2026-07-31T23:30:00Z", true)).toBe("1 August 2026, 00:30 UK time")
    expect(coverBand(72)).toMatchObject({ verdict: "PROCEED", label: bandFromTotal(72).label })
    expect(coverBand(10).verdict).toBe("AVOID")
  })
})
