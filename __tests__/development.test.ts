import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"
import {
  calculateDevelopment,
  drawdownUtilisationFor,
  nudgeDevelopmentInputs,
  DRAWDOWN_UTILISATION,
  DEV_SENSITIVITY_STEPS,
} from "@/lib/developmentCalculations"
import { calculateAll } from "@/lib/calculations"
import { DevAppraisalCard } from "@/components/analyse/dev-appraisal-card"
import type { PropertyFormData } from "@/lib/types"

// OL4 scheme from scripts/verify-development-ol4.ts (8 units, 620 m²).
const scheme = {
  address: "OL4 4QT Test Plot", postcode: "OL4 4QT", purchasePrice: 350000,
  propertyType: "house", investmentType: "development", bedrooms: 0, condition: "good",
  buyerType: "additional", refurbishmentBudget: 0, legalFees: 3000, surveyCosts: 5000,
  purchaseType: "cash", depositPercentage: 0, interestRate: 0, mortgageTerm: 25,
  mortgageType: "interest-only", monthlyRent: 0, sdltRateType: "residential",
  devUnitMix: [
    { unitType: "2-bed-flat", numberOfUnits: 4, avgSizeM2: 60, salePricePerUnit: 180000 },
    { unitType: "3-bed-house", numberOfUnits: 3, avgSizeM2: 90, salePricePerUnit: 260000 },
    { unitType: "4-bed-house", numberOfUnits: 1, avgSizeM2: 110, salePricePerUnit: 320000 },
  ],
  devBuildCostPerM2: 1600, devAbnormals: 40000, devContingencyPercent: 10,
  devArchitectPercent: 6, devStructuralEngineerPercent: 2, devQsPercent: 1.5,
  devProjectManagerPercent: 2, devPlanningConsultantFixed: 5000, devBuildingControlFixed: 2500,
  devWarrantyPercent: 1.2, devSapEpcCostPerUnit: 500,
  devCILRatePerM2: 80.65, devS106PerUnit: 10000, devBuildingRegsFixed: 1200, devPlanningAppFee: 4624,
  devFinanceLTC: 65, devFinanceDay1Percent: 50, devFinanceRate: 8.5,
  devFinanceArrangementFeePercent: 2, devFinanceMonitoringFeeMonthly: 500,
  devFinanceTermMonths: 18, devFinanceExitFeePercent: 1, devFinanceRolledUp: true,
  devLenderValuationFee: 1500, devSalesAgentPercent: 1.5, devSalesLegalPerUnit: 1500,
  devMarketingCostsFixed: 15000, devMarketingPerUnit: 500, devSalesPeriodMonths: 6,
} as unknown as PropertyFormData

describe("drawdown S-curve", () => {
  test("defaults to the S-curve at 57.5%, inside the 55–60% appraisal range", () => {
    expect(drawdownUtilisationFor(scheme)).toEqual({ profile: "s-curve", factor: 0.575 })
    const d = calculateDevelopment(scheme)
    expect(d.financeDrawdownProfile).toBe("s-curve")
    expect(d.financeUtilisationPercent).toBe(57.5)
    expect(DRAWDOWN_UTILISATION["s-curve"]).toBeGreaterThanOrEqual(0.55)
    expect(DRAWDOWN_UTILISATION["s-curve"]).toBeLessThanOrEqual(0.6)
  })

  test("construction interest = tranche × rate × term × utilisation; day-1 runs the full term", () => {
    const d = calculateDevelopment(scheme)
    const tranche = d.financeFacilityLoan - d.financeDay1Drawdown
    expect(d.financeDay1Drawdown).toBe(175000) // 50% of £350k land
    expect(d.financeConstructionInterest).toBeCloseTo(tranche * 0.085 * 1.5 * 0.575, -1)
    expect(d.financeDay1Interest).toBe(Math.round(175000 * 0.085 * 1.5))
    // Each part is rounded to the pound, so allow ±1.
    expect(
      Math.abs(d.financeInterest - (d.financeDay1Interest + d.financeConstructionInterest + d.financeSalesOverrunInterest)),
    ).toBeLessThanOrEqual(1)
  })

  test("profile is configurable; linear reproduces the old 50% convention", () => {
    const lin = calculateDevelopment({ ...scheme, devDrawdownProfile: "linear" })
    const s = calculateDevelopment(scheme)
    expect(lin.financeUtilisationPercent).toBe(50)
    expect(s.financeConstructionInterest / lin.financeConstructionInterest).toBeCloseTo(1.15, 2)
    expect(s.grossProfit).toBeLessThan(lin.grossProfit)
    expect(calculateDevelopment({ ...scheme, devDrawdownProfile: "front-loaded" }).financeUtilisationPercent).toBe(65)
    expect(calculateDevelopment({ ...scheme, devDrawdownProfile: "back-loaded" }).financeUtilisationPercent).toBe(45)
  })

  test("a user utilisation figure overrides the profile; blank falls back", () => {
    const c = calculateDevelopment({ ...scheme, devDrawdownProfile: "linear", devDrawdownUtilisationPercent: 62 })
    expect(c.financeDrawdownProfile).toBe("custom")
    expect(c.financeUtilisationPercent).toBe(62)
    expect(drawdownUtilisationFor({ ...scheme, devDrawdownUtilisationPercent: undefined }).profile).toBe("s-curve")
  })
})

describe("sensitivity grid", () => {
  const d = calculateDevelopment(scheme)

  test("is 3×3 over −10/0/+10% build cost (rows) and GDV (columns)", () => {
    expect(d.sensitivityGrid).toHaveLength(3)
    d.sensitivityGrid.forEach((row, i) => {
      expect(row.map((c) => c.gdvDeltaPct)).toEqual([...DEV_SENSITIVITY_STEPS])
      row.forEach((c) => expect(c.buildDeltaPct).toBe(DEV_SENSITIVITY_STEPS[i]))
    })
  })

  test("base cell equals the headline result", () => {
    const base = d.sensitivityGrid[1][1]
    expect(base).toMatchObject({
      grossProfit: d.grossProfit, profitOnCost: d.profitOnCost,
      profitOnGDV: d.profitOnGDV, residualLandValue: d.residualLandValue,
    })
  })

  test("every cell matches a direct recalculation", () => {
    for (const row of d.sensitivityGrid) {
      for (const c of row) {
        const direct = calculateDevelopment(
          nudgeDevelopmentInputs(scheme, { gdvPct: c.gdvDeltaPct, buildPct: c.buildDeltaPct }),
        )
        expect(c.grossProfit).toBe(direct.grossProfit)
        expect(c.profitOnCost).toBe(direct.profitOnCost)
        expect(c.profitOnGDV).toBe(direct.profitOnGDV)
        expect(c.residualLandValue).toBe(direct.residualLandValue)
      }
    }
  })

  test("±10% GDV moves GDV by 10%; ±10% build moves construction by 10%", () => {
    const up = calculateDevelopment(nudgeDevelopmentInputs(scheme, { gdvPct: 10, buildPct: 10 }))
    expect(up.totalGDV).toBe(Math.round(d.totalGDV * 1.1))
    expect(up.constructionTotal).toBeCloseTo(d.constructionTotal * 1.1, -1)
  })

  test("profit rises with GDV and falls with build cost", () => {
    const g = d.sensitivityGrid
    for (const row of g) expect(row[0].grossProfit).toBeLessThan(row[2].grossProfit)
    for (let j = 0; j < 3; j++) expect(g[0][j].grossProfit).toBeGreaterThan(g[2][j].grossProfit)
  })

  test("calculateAll carries the grid for development deals", () => {
    expect(calculateAll(scheme).development?.sensitivityGrid).toHaveLength(3)
  })
})

describe("residual land value", () => {
  test("back-solves a 20% profit on cost: (net GDV ÷ 1.2 − other costs) ÷ (1 + SDLT rate)", () => {
    const d = calculateDevelopment(nudgeDevelopmentInputs(scheme, { gdvPct: 40 }))
    expect(d.residualLandValue).toBeGreaterThan(0)
    const netGDV = d.totalGDV - d.affordableHousingDiscount
    const otherCosts = d.totalDevelopmentCost - d.acquisitionTotal + d.acquisitionLegal + d.acquisitionSurvey
    const expected = (netGDV / 1.2 - otherCosts) / (1 + d.acquisitionSDLT / d.acquisitionPrice)
    expect(Math.abs(d.residualLandValue - expected)).toBeLessThan(10)
    expect(d.rlvProfitTargetPercent).toBe(20)
    expect(d.landPremiumOverAsk).toBe(d.residualLandValue - d.acquisitionPrice)
  })

  test("is never negative", () => {
    const loss = calculateDevelopment(nudgeDevelopmentInputs(scheme, { gdvPct: -60 }))
    expect(loss.residualLandValue).toBe(0)
  })
})

describe("CIL and s106", () => {
  test("are computed as separate lines", () => {
    const d = calculateDevelopment(scheme)
    expect(d.cilTotal).toBe(Math.round(620 * 80.65))
    expect(d.s106Total).toBe(80000)
    expect(d.planningObligationsTotal).toBe(Math.round(620 * 80.65 + 80000 + 1200 + 4624))
  })

  test("appraisal card shows CIL, s106, the utilisation and the grid", () => {
    const d = calculateDevelopment(scheme)
    const html = renderToStaticMarkup(React.createElement(DevAppraisalCard, { dev: d }))
    expect(html).toContain("CIL")
    expect(html).toContain("Section 106")
    expect(html).toContain("£50,003")
    expect(html).toContain("£80,000")
    expect(html).toContain("Planning and building regs fees")
    expect(html).toContain("57.5%")
    expect(html).toContain("S-curve")
    expect(html).toContain("Profit on GDV")
    expect(html).toContain("Residual land value")
    expect((html.match(/<td/g) ?? []).length).toBe(9)
    expect(html).toContain(`${d.profitOnCost.toFixed(1)}%`)
  })
})
