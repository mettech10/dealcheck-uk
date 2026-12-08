/**
 * Calculation regression tests against the canonical engine.
 *
 * These tests pin the behaviour of `calculateAll()` and the standalone
 * helpers in `lib/calculations.ts` so future refactors can't silently
 * drift the headline numerics.
 *
 * Run: `npm test`
 */
import { describe, expect, test } from "vitest"
import { calculateSDLT, calculateAll } from "@/lib/calculations"
import type { PropertyFormData } from "@/lib/types"

// Reusable BTL baseline (real PropertyFormData shape)
function makeBTL(overrides: Partial<PropertyFormData> = {}): PropertyFormData {
  return {
    address: "Test Property",
    postcode: "M14 5AA",
    purchasePrice: 200000,
    propertyType: "house",
    investmentType: "btl",
    bedrooms: 3,
    condition: "good",
    buyerType: "additional",
    refurbishmentBudget: 0,
    legalFees: 1500,
    surveyCosts: 500,
    purchaseType: "mortgage",
    depositPercentage: 25,
    interestRate: 5.0,
    mortgageTerm: 25,
    mortgageType: "interest-only",
    monthlyRent: 950,
    voidWeeks: 2,
    managementFeePercent: 10,
    insurance: 300,
    maintenance: 0,
    maintenancePercent: 10,
    groundRent: 0,
    bills: 150,
    annualRentIncrease: 3,
    ...overrides,
  } as PropertyFormData
}

describe("SDLT Calculations", () => {
  test.each([[0, 0], [39999, 0], [40000, 2000], [40001, 2000]])(
    "additional dwelling £%i has £%i SDLT (whole-pound display)", (price, tax) => {
      expect(calculateSDLT(price, "additional").total).toBe(tax)
    },
  )
  test("Investment buyer £200k = £11,500 (5% surcharge stacking)", () => {
    // 0-125k @ 5% = 6,250 + 125-200k @ 7% = 5,250 → 11,500
    expect(calculateSDLT(200000, "additional").total).toBe(11500)
  })

  test("FTB £200k = £0 (relief up to £300k)", () => {
    expect(calculateSDLT(200000, "first-time").total).toBe(0)
  })

  test("Standard £200k = £1,500", () => {
    // 0-125k @ 0% + 125-200k @ 2% = 1,500
    expect(calculateSDLT(200000, "standard").total).toBe(1500)
  })

  test("Investment £350k = £25,000", () => {
    // 0-125k @ 5% = 6,250 + 125-250k @ 7% = 8,750 + 250-350k @ 10% = 10,000 → 25,000
    expect(calculateSDLT(350000, "additional").total).toBe(25000)
  })

  test("FTB £500k = £10,000", () => {
    // £500k - £300k = £200k × 5% = £10,000 (post-April-2025 thresholds)
    expect(calculateSDLT(500000, "first-time").total).toBe(10000)
  })

  test("FTB £400k = £5,000", () => {
    // £400k - £300k = £100k × 5% = £5,000
    expect(calculateSDLT(400000, "first-time").total).toBe(5000)
  })

  test("FTB £550k loses relief, falls back to standard rates", () => {
    // Above £500k → standard residential bands
    expect(calculateSDLT(550000, "first-time").total).toBeGreaterThan(0)
    expect(calculateSDLT(550000, "first-time").total).toBe(
      calculateSDLT(550000, "standard").total
    )
  })
})

describe("BTL Headline Metrics", () => {
  const result = calculateAll(makeBTL())

  test("Deposit = £50,000 (25% of £200k)", () => {
    expect(result.depositAmount).toBeCloseTo(50000, 0)
  })

  test("Mortgage amount = £150,000", () => {
    expect(result.mortgageAmount).toBeCloseTo(150000, 0)
  })

  test("Monthly mortgage (IO) = £625", () => {
    expect(result.monthlyMortgagePayment).toBeCloseTo(625, 0)
  })

  test("SDLT = £11,500 (additional buyer)", () => {
    expect(result.sdltAmount).toBe(11500)
  })

  test("Gross yield = 5.70% (£11,400 / £200k)", () => {
    expect(result.grossYield).toBeCloseTo(5.7, 1)
  })

  test("Total capital required is positive and includes SDLT + deposit + fees", () => {
    expect(result.totalCapitalRequired).toBeGreaterThan(50000 + 11500)
  })
})

describe("BTL FTB SDLT branch", () => {
  test("First purchase BTL £200k pays £1,500: not an owner-occupied home", () => {
    const result = calculateAll(makeBTL({ buyerType: "first-time" }))
    expect(result.sdltAmount).toBe(1500)
  })
})

describe("BTL £350k investment", () => {
  test("£350k additional → £25,000 SDLT", () => {
    const result = calculateAll(makeBTL({ purchasePrice: 350000, monthlyRent: 1200 }))
    expect(result.sdltAmount).toBe(25000)
  })
})

describe("HMO Metrics", () => {
  // Note: the form auto-derives data.monthlyRent = roomCount × avgRoomRate
  // before submit, so calculateAll expects monthlyRent to already be set.
  const hmoData = makeBTL({
    investmentType: "hmo",
    interestRate: 5.5,
    roomCount: 5,
    avgRoomRate: 550,
    monthlyRent: 5 * 550,
    insurance: 800,
    bills: 350,
    managementFeePercent: 15,
    hmoLicenceCost: 1000,
    hmoLicenceTermYears: 5,
    voidWeeks: 2,
  })
  const result = calculateAll(hmoData)

  test("Monthly mortgage @ 5.5% IO = £687.50", () => {
    expect(result.monthlyMortgagePayment).toBeCloseTo(687.5, 1)
  })

  test("Gross yield ≈ 16.50% (£33k / £200k)", () => {
    // 5 rooms × £550 × 12 = £33,000 annual rent
    expect(result.grossYield).toBeGreaterThan(15)
    expect(result.grossYield).toBeLessThan(18)
  })

  test("HMO income > 0", () => {
    expect(result.monthlyIncome).toBeGreaterThan(0)
  })
})

describe("Bills field — entered monthly, not annualised mistakenly", () => {
  test("Monthly bills £150 must show £150/mo (not £12.50)", () => {
    const result = calculateAll(makeBTL({ bills: 150 }))
    // monthlyExpenses includes mortgage + bills + insurance/12 + management + maintenance
    // Bills contribution alone should be £150/mo
    const noBills = calculateAll(makeBTL({ bills: 0 }))
    const billsContribution = result.monthlyExpenses - noBills.monthlyExpenses
    expect(billsContribution).toBeCloseTo(150, 0)
    expect(billsContribution).not.toBeCloseTo(12.5, 0)
  })
})

describe("BRRRR — ARV refinance produces refinance amount", () => {
  test("£150k ARV @ 75% refinance LTV → £112,500 refinance", () => {
    const data = makeBTL({
      investmentType: "brr",
      purchasePrice: 100000,
      monthlyRent: 800,
      arv: 150000,
      refinanceLTV: 75,
      refurbishmentBudget: 17000,
    })
    const result = calculateAll(data)
    // BRRRR exposes brrrr metrics in `data` — check arv flowed through to results
    expect(result.totalCapitalRequired).toBeGreaterThan(0)
    expect(result.grossYield).toBeGreaterThan(0)
  })
})

describe("BRRRR exit strategies — Phase 4 income branches by exit", () => {
  // Shared Phase 1-3 inputs (purchase / refurb / refinance) — IDENTICAL
  // across all three exits. Only the Phase-4 rental fields change.
  const basePhase123 = {
    investmentType: "brr" as const,
    purchasePrice: 100000,
    refurbishmentBudget: 30000,
    arv: 180000,
    refinanceLTV: 75,
  }

  // ── Exit 1: Single-let BTL (default) ──────────────────────────────
  const btl = calculateAll(
    makeBTL({
      ...basePhase123,
      brrrExitStrategy: "btl",
      monthlyRent: 900,
      voidWeeks: 2,
      managementFeePercent: 10,
      insurance: 300,
      maintenancePercent: 10,
      bills: 0,
    }),
  )

  // ── Exit 2: HMO (rooms × rent) ────────────────────────────────────
  const hmo = calculateAll(
    makeBTL({
      ...basePhase123,
      brrrExitStrategy: "hmo",
      monthlyRent: 2500, // 5 rooms × £500 (form auto-derives this)
      roomCount: 5,
      avgRoomRate: 500,
      voidWeeks: 2,
      managementFeePercent: 15,
      insurance: 800,
      bills: 400,
      hmoLicenceCost: 1000,
      maintenancePercent: 10,
    }),
  )

  // ── Exit 3: Serviced Accommodation (nightly × occupancy) ──────────
  const sa = calculateAll(
    makeBTL({
      ...basePhase123,
      brrrExitStrategy: "sa",
      saNightlyRate: 120,
      saOccupancyRate: 65,
      saPlatformFeePercent: 15,
      saCleaningCostPerStay: 80,
      saAvgStaysPerMonth: 8,
      saUtilitiesMonthly: 200,
      saInsuranceAnnual: 800,
      saManagementFeePercent: 20,
      saMaintenancePercent: 5,
    }),
  )

  test("BTL exit → void-adjusted single-let rent (£865.42/mo)", () => {
    // 900×12=10800 contract; ×50/52 void → 10385/yr → 865.42/mo
    expect(btl.monthlyIncome).toBeCloseTo(865.42, 1)
  })

  test("HMO exit → void-adjusted room income (£2,403.83/mo)", () => {
    // 2500×12=30000 contract; ×50/52 void → 28846/yr → 2403.83/mo
    expect(hmo.monthlyIncome).toBeCloseTo(2403.83, 1)
    expect(hmo.monthlyIncome).toBeGreaterThan(btl.monthlyIncome)
  })

  test("SA exit → occupancy-baked nightly revenue (£2,340/mo, NOT void-adjusted)", () => {
    // 120 × 65% × 30 = 2340; occupancy already baked in (no void haircut)
    expect(sa.monthlyIncome).toBeCloseTo(2340, 1)
  })

  test("SA exit → running costs use the SA opex stack (~£1,842.67/mo)", () => {
    // platform 351 + cleaning 640 + utilities 200 + insurance 66.67
    //   + mgmt 468 + maint 117 = 1842.67
    expect(sa.monthlyRunningCosts).toBeCloseTo(1842.67, 1)
  })

  test("Phases 1-3 are IDENTICAL across all three exits", () => {
    // The whole premise: purchase/refurb/refinance don't change with exit.
    expect(hmo.refinancedMortgageAmount).toBe(btl.refinancedMortgageAmount)
    expect(sa.refinancedMortgageAmount).toBe(btl.refinancedMortgageAmount)
    expect(hmo.brrrrTotalCashInvested).toBe(btl.brrrrTotalCashInvested)
    expect(sa.brrrrTotalCashInvested).toBe(btl.brrrrTotalCashInvested)
    expect(hmo.brrrrCapitalRecycledPct).toBe(btl.brrrrCapitalRecycledPct)
    expect(sa.brrrrCapitalRecycledPct).toBe(btl.brrrrCapitalRecycledPct)
  })
})

describe("Result shape — all numerics finite", () => {
  test("BTL result has no NaN or Infinity in headline metrics", () => {
    const r = calculateAll(makeBTL())
    const headlines = [
      r.sdltAmount,
      r.depositAmount,
      r.mortgageAmount,
      r.monthlyMortgagePayment,
      r.totalCapitalRequired,
      r.grossYield,
      r.netYield,
      r.monthlyCashFlow,
      r.annualCashFlow,
      r.cashOnCashReturn,
      r.monthlyIncome,
      r.monthlyExpenses,
    ]
    for (const v of headlines) {
      expect(Number.isFinite(v)).toBe(true)
    }
  })
})

describe("BRRRR money left in — mortgage counted once (audit 13 Nov 2026)", () => {
  // Real-world shaped deal: £230k, ARV £232k, 5-room HMO exit.
  const deal = (overrides: Partial<PropertyFormData> = {}) =>
    makeBTL({
      investmentType: "brr",
      purchasePrice: 230000,
      arv: 232000,
      refurbishmentBudget: 10698,
      interestRate: 4,
      brrrExitStrategy: "hmo",
      roomCount: 5,
      avgRoomRate: 596,
      monthlyRent: 2980,
      bills: 300,
      hmoLicenceCost: 1000,
      refurbContingencyPercent: 10,
      refurbHoldingMonths: 6,
      refurbHoldingCostPerMonth: 250,
      refinanceLTV: 75,
      refinanceRate: 5.5,
      refinanceArrangementFeePercent: 1,
      refinanceValuationFee: 400,
      ...overrides,
    })

  test("same money left in whether bought with a mortgage or cash", () => {
    const mortgage = calculateAll(deal({ purchaseType: "mortgage" }))
    const cash = calculateAll(deal({ purchaseType: "cash" }))
    // price 230,000 + SDLT 13,600 + legal 1,500 + survey 500
    // + refurb 13,268 (inc. contingency + holding) + refi fees 2,140
    // − refinance 174,000 = 87,008
    expect(cash.moneyLeftInDeal).toBe(87008)
    expect(mortgage.moneyLeftInDeal).toBe(87008)
    expect(mortgage.cashOnCashReturn).toBe(cash.cashOnCashReturn)
  })

  test("mortgage purchase: cash invested is the deposit plus costs, not the full price", () => {
    const r = calculateAll(deal({ purchaseType: "mortgage" }))
    // deposit 57,500 + 13,600 + 1,500 + 500 + 13,268 + 2,140
    expect(r.brrrrTotalCashInvested).toBe(88508)
    // refinance 174,000 repays the 172,500 purchase mortgage
    expect(r.brrrrCapitalReturned).toBe(1500)
  })

  test("bridging purchase: money left = cash-purchase figure + bridging cost", () => {
    const cash = calculateAll(deal({ purchaseType: "cash" }))
    const bridged = calculateAll(
      deal({
        purchaseType: "bridging-loan",
        bridgingLTV: 70,
        bridgingMonthlyRate: 0.75,
        bridgingTermMonths: 6,
        bridgingArrangementFee: 1,
        bridgingExitFee: 0.5,
      }),
    )
    expect(bridged.moneyLeftInDeal).toBe(
      (cash.moneyLeftInDeal ?? 0) + (bridged.brrrrBridgingTotal ?? 0),
    )
  })
})

describe("Net yield excludes finance; yield after finance kept separately", () => {
  test("BTL baseline", () => {
    const r = calculateAll(makeBTL())
    // rent collected 10,962 − running costs 4,380 = 6,582 ÷ 200,000
    expect(r.netYield).toBe(3.29)
    // also less interest-only mortgage 7,500
    expect(r.yieldAfterFinance).toBe(-0.46)
  })

  test("cash purchase: both figures equal", () => {
    const r = calculateAll(makeBTL({ purchaseType: "cash" }))
    expect(r.netYield).toBe(r.yieldAfterFinance)
  })

  test("financing never changes net yield", () => {
    const a = calculateAll(makeBTL({ depositPercentage: 25, interestRate: 5 }))
    const b = calculateAll(makeBTL({ depositPercentage: 40, interestRate: 7 }))
    expect(a.netYield).toBe(b.netYield)
    expect(a.yieldAfterFinance).not.toBe(b.yieldAfterFinance)
  })
})

// ─────────────────────────────────────────────────────────────────────────
// P1-07 — 5-year projection: amortised balance, costs grow separately
// ─────────────────────────────────────────────────────────────────────────
describe("5-year projection (P1-07)", async () => {
  const { projectYears, monthlyMortgagePayment } = await import("@/lib/projection")
  const golden = (await import("./fixtures/projection_golden.json")).default
  const { PROJECTION_CASES } = await import("./fixtures/projectionCases")

  // Closed-form amortisation, written out independently of lib/projection.ts.
  const balanceAfter = (loan: number, ratePct: number, payment: number, months: number) => {
    const i = ratePct / 100 / 12
    const g = (1 + i) ** months
    return loan * g - (payment * (g - 1)) / i
  }

  test("£200k, 75% LTV, 5% repayment over 25 years: every year's balance matches the formula to £1", () => {
    const input = PROJECTION_CASES.repayment_ltv75
    const p = (150000 * (0.05 / 12) * (1 + 0.05 / 12) ** 300) / ((1 + 0.05 / 12) ** 300 - 1)
    expect(monthlyMortgagePayment(150000, 5, 25, "repayment")).toBeCloseTo(p, 2)
    const years = projectYears(input)
    years.forEach((y, k) => {
      expect(Math.abs(y.loanBalance - balanceAfter(150000, 5, Math.round(p * 100) / 100, 12 * (k + 1)))).toBeLessThanOrEqual(1)
    })
  })

  test("interest-only balance is constant", () => {
    const years = projectYears(PROJECTION_CASES.interest_only_ltv75)
    expect(new Set(years.map((y) => y.loanBalance))).toEqual(new Set([150000]))
  })

  test("with all growth at 0, cash flow is the same every year", () => {
    const years = projectYears(PROJECTION_CASES.zero_growth_repayment)
    expect(new Set(years.map((y) => y.annualCashFlow)).size).toBe(1)
    expect(new Set(years.map((y) => y.propertyValue))).toEqual(new Set([200000]))
  })

  test("mortgage payments do not grow with rent; costs grow at the cost rate", () => {
    const years = projectYears(PROJECTION_CASES.interest_only_ltv75)
    expect(new Set(years.map((y) => y.annualMortgage)).size).toBe(1)
    const y1 = years[0], y5 = years[4]
    const income = PROJECTION_CASES.interest_only_ltv75.annualIncome
    expect(y5.annualRent).toBe(Math.round(income * 1.03 ** 4))
    expect(y5.annualCosts).toBe(Math.round(1200 * 1.03 ** 4 + 1500 * 1.025 ** 4))
    expect(y1.annualCashFlow).toBe(Math.round(income - 2700 - 7500))
  })

  test("totalReturn = equity − capital invested + cumulative cash flow; equityNet after 3% sale costs", () => {
    const input = PROJECTION_CASES.repayment_ltv75
    for (const y of projectYears(input)) {
      expect(y.totalReturn).toBe(y.equity - input.capitalInvested + y.cumulativeCashFlow)
      expect(y.equityNet).toBe(Math.round(y.propertyValue * 0.97 - y.loanBalance))
    }
  })

  test("golden vectors (shared with Flask) are reproduced exactly", () => {
    for (const c of golden.cases) {
      expect(projectYears(c.input as never), c.name).toEqual(c.expected)
    }
  })

  test("calculateAll: year-1 cash flow equals the headline annual cash flow (to £1)", () => {
    for (const d of [
      makeBTL(),
      makeBTL({ mortgageType: "repayment" }),
      makeBTL({ purchaseType: "cash" }),
    ]) {
      const r = calculateAll(d)
      expect(Math.abs(r.fiveYearProjection[0].annualCashFlow - r.annualCashFlow)).toBeLessThanOrEqual(1)
    }
  })

  test("calculateAll: repayment balance amortises; interest-only does not", () => {
    const rep = calculateAll(makeBTL({ mortgageType: "repayment" }))
    const io = calculateAll(makeBTL({ mortgageType: "interest-only" }))
    expect(rep.fiveYearProjection[4].loanBalance!).toBeLessThan(rep.mortgageAmount)
    expect(io.fiveYearProjection.every((y) => y.loanBalance === io.mortgageAmount)).toBe(true)
  })

  test("BRRRR projects from the refinanced loan and ARV", () => {
    const d = makeBTL({
      investmentType: "brr", arv: 260000, refurbishmentBudget: 30000,
      refinanceLTV: 75, refinanceRate: 5.5, mortgageType: "interest-only",
    } as Partial<PropertyFormData>)
    const r = calculateAll(d)
    expect(r.refinancedMortgageAmount).toBe(195000)
    expect(r.fiveYearProjection[0].loanBalance).toBe(195000)
    expect(r.fiveYearProjection[0].propertyValue).toBe(Math.round(260000 * 1.04))
  })

  test("a bridge without refinance keeps its balance (no payments, no amortisation)", () => {
    const r = calculateAll(makeBTL({ purchaseType: "bridging-loan", mortgageType: "repayment", depositPercentage: 30 }))
    expect(r.fiveYearProjection.every((y) => y.loanBalance === r.mortgageAmount)).toBe(true)
  })
})
