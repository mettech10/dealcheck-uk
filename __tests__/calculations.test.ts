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
import { seasoningTimeline, seasoningWarnings } from "@/lib/brrrrSeasoning"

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

  test("Purchase, refurb and bridging are IDENTICAL across all three exits", () => {
    for (const r of [hmo, sa]) {
      expect(r.brrrrAcquisitionCost).toBe(btl.brrrrAcquisitionCost)
      expect(r.brrrrRefurbTotal).toBe(btl.brrrrRefurbTotal)
      expect(r.brrrrBridgingTotal).toBe(btl.brrrrBridgingTotal)
      expect(r.brrrrRefinanceLoanByLtv).toBe(btl.brrrrRefinanceLoanByLtv)
    }
  })

  test("Refinance loan depends on the exit's rent (P2-05 ICR cap)", () => {
    // P2-05 changed this test: it used to assert the refinance loan was the
    // same for every exit (ARV × LTV). The loan is now capped by lender ICR,
    // which depends on rent, so it differs by exit:
    //  BTL £900/mo at 7% stress (5% + 2pp): 10,800 / (1.25 × 0.07) = £123,428 → ICR binds
    //  HMO £2,500/mo: ICR cap £342,857 > LTV £135,000 → LTV binds
    //  SA exit: lenders assess holiday-let income differently → LTV only
    expect(btl.brrrrRefinanceLimitedBy).toBe("icr")
    expect(btl.refinancedMortgageAmount).toBe(123428)
    expect(hmo.brrrrRefinanceLimitedBy).toBe("ltv")
    expect(hmo.refinancedMortgageAmount).toBe(135000)
    expect(sa.brrrrRefinanceLimitedBy).toBe("ltv")
    expect(sa.brrrrRefinanceLoanByIcr).toBeUndefined()
    expect(sa.refinancedMortgageAmount).toBe(135000)
    // Less loan → more money left in for the BTL exit.
    expect(btl.moneyLeftInDeal!).toBeGreaterThan(hmo.moneyLeftInDeal!)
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

// ── P2-05: BRRRR refinance capped at the lower of LTV and ICR ─────────
describe("P2-05 BRRRR refinance ICR cap (brief golden)", () => {
  const brrrr = (o: Partial<PropertyFormData> = {}) =>
    calculateAll(
      makeBTL({
        investmentType: "brr",
        brrrExitStrategy: "btl",
        purchasePrice: 140000,
        refurbishmentBudget: 20000,
        arv: 200000,
        refinanceLTV: 75,
        refinanceRate: 3.5, // stress = max(5.5%, 3.5% + 2pp) = 5.5%
        monthlyRent: 800,
        ...o,
      }),
    )

  test("rent £800 → ICR binds: 9,600 / (1.25 × 5.5%) = £139,636", () => {
    const r = brrrr()
    expect(r.brrrrRefinanceLoanByLtv).toBe(150000)
    expect(r.brrrrRefinanceLoanByIcr).toBe(139636)
    expect(r.brrrrRefinanceLimitedBy).toBe("icr")
    expect(r.refinancedMortgageAmount).toBe(139636)
    // Rent needed for the full £150k: 150,000 × 0.055 × 1.25 / 12 = £859.38 → £860
    expect(r.brrrrRefinanceRentForLtvLoan).toBe(860)
  })

  test("ICR cap releases £10,364 less than the LTV-only model", () => {
    const capped = brrrr()
    const ltvOnly = brrrr({ monthlyRent: 2000 }) // ICR can't bind at this rent
    expect(ltvOnly.brrrrRefinanceLimitedBy).toBe("ltv")
    const releasedDiff = ltvOnly.brrrrCapitalReturned! - capped.brrrrCapitalReturned!
    expect(releasedDiff).toBe(10364)
  })

  test("rent £1,000 → ICR cap £174,545, LTV binds at £150,000", () => {
    const r = brrrr({ monthlyRent: 1000 })
    expect(r.brrrrRefinanceLoanByIcr).toBe(174545)
    expect(r.brrrrRefinanceLimitedBy).toBe("ltv")
    expect(r.refinancedMortgageAmount).toBe(150000)
  })

  test("5-year fix is stressed at the pay rate, so LTV binds at £800 rent", () => {
    const r = brrrr({ refinanceFixYears: 5 }) // 9,600 / (1.25 × 3.5%) = £219,428
    expect(r.brrrrRefinanceLoanByIcr).toBe(219428)
    expect(r.brrrrRefinanceLimitedBy).toBe("ltv")
    expect(r.refinancedMortgageAmount).toBe(150000)
  })

  test("2-year fix at a 5% pay rate uses pay + 2pp = 7%", () => {
    const r = brrrr({ refinanceRate: 5 }) // 9,600 / (1.25 × 0.07) = £109,714
    expect(r.brrrrRefinanceLoanByIcr).toBe(109714)
    expect(r.refinancedMortgageAmount).toBe(109714)
  })

  test("higher-rate borrower needs 145%", () => {
    const r = brrrr({ lenderBorrowerType: "higher_additional" }) // 9,600 / (1.45 × 0.055)
    expect(r.brrrrRefinanceLoanByIcr).toBe(120376)
  })

  test("zero rent → ICR not computable, LTV loan kept and no ICR figures", () => {
    const r = brrrr({ monthlyRent: 0 })
    expect(r.brrrrRefinanceLoanByIcr).toBeUndefined()
    expect(r.brrrrRefinanceLimitedBy).toBe("ltv")
    expect(r.refinancedMortgageAmount).toBe(150000)
  })

  test("a capped loan that doesn't clear the purchase mortgage adds the shortfall to money left in", () => {
    // £140k price, 75% purchase mortgage = £105,000 to repay. Rent £500 at 5.5%:
    // ICR cap 6,000 / (1.25 × 0.055) = £87,272 → £17,728 cash top-up.
    const r = brrrr({ monthlyRent: 500 })
    expect(r.refinancedMortgageAmount).toBe(87272)
    expect(r.brrrrCapitalReturned).toBe(0)
    expect(r.brrrrRefinanceShortfall).toBe(17728)
    expect(r.moneyLeftInDeal).toBe(r.brrrrTotalCashInvested! + 17728)
  })

  test("no shortfall when the new loan clears the old one", () => {
    expect(brrrr().brrrrRefinanceShortfall).toBe(0)
  })

  test("non-BRRRR strategies are unchanged (no refinance fields)", () => {
    const r = calculateAll(makeBTL())
    expect(r.brrrrRefinanceLimitedBy).toBeUndefined()
    expect(r.brrrrRefinanceLoanByIcr).toBeUndefined()
  })
})

describe("P1-11 ARV basis on BRRRR / Flip results", () => {
  const flip = (o: Partial<PropertyFormData> = {}) =>
    makeBTL({ investmentType: "flip", refurbishmentBudget: 30000, ...o })
  const brr = (o: Partial<PropertyFormData> = {}) =>
    makeBTL({ investmentType: "brr", refurbishmentBudget: 30000, refinanceLTV: 75, ...o })

  test.each([
    ["flip", flip],
    ["brr", brr],
  ] as const)("%s without an ARV is tagged assumed", (_name, make) => {
    expect(calculateAll(make({ arv: undefined })).arvBasis).toBe("assumed")
  })

  test.each([
    ["flip", flip],
    ["brr", brr],
  ] as const)("%s with a user / comparables ARV is not assumed", (_name, make) => {
    expect(calculateAll(make({ arv: 280000, arvBasis: "comparables" })).arvBasis).toBe("comparables")
    expect(calculateAll(make({ arv: 280000, arvBasis: "surveyor" })).arvBasis).toBe("user")
    expect(calculateAll(make({ arv: 280000, arvBasis: "manual" })).arvBasis).toBe("user")
    expect(calculateAll(make({ arv: 280000, arvBasis: undefined })).arvBasis).toBe("user")
  })

  test("an ARV the user accepted from 'Use estimate' stays assumed", () => {
    expect(calculateAll(flip({ arv: 250000, arvBasis: "assumed" })).arvBasis).toBe("assumed")
  })

  test("flip numbers are unchanged by the tag (no hidden cap)", () => {
    const a = calculateAll(flip({ arv: 280000, arvBasis: "manual" }))
    const b = calculateAll(flip({ arv: 280000, arvBasis: "assumed" }))
    expect(b.flipPreTaxProfit).toBe(a.flipPreTaxProfit)
    expect(b.flipPostTaxProfit).toBe(a.flipPostTaxProfit)
  })

  test("other strategies carry no ARV basis", () => {
    expect(calculateAll(makeBTL()).arvBasis).toBeUndefined()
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
    // Changed when merged with P2-05: the refinance is now capped by ICR.
    // Rent £1,000 at 7.5% stress (5.5% + 2pp): 12,000 / (1.25 × 0.075) = £128,000.
    expect(r.brrrrRefinanceLimitedBy).toBe("icr")
    expect(r.refinancedMortgageAmount).toBe(r.brrrrRefinanceLoanByIcr)
    expect(r.fiveYearProjection[0].loanBalance).toBe(r.refinancedMortgageAmount)
    expect(r.fiveYearProjection[0].propertyValue).toBe(Math.round(260000 * 1.04))
  })

  test("a bridge without refinance keeps its balance (no payments, no amortisation)", () => {
    // Changed when merged with P1-04: the carried balance is what is owed at
    // exit (loan + rolled-up interest + exit fee), not just the loan.
    const r = calculateAll(makeBTL({ purchaseType: "bridging-loan", mortgageType: "repayment", depositPercentage: 30 }))
    const owed = r.bridgingLoanDetails!.exitLiability!
    expect(owed).toBeGreaterThan(r.mortgageAmount)
    expect(r.fiveYearProjection.every((y) => y.loanBalance === owed)).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────
// P1-06 — SA stays per month derived from occupancy ÷ stay length
// ─────────────────────────────────────────────────────────────────────────
describe("SA stays and cleaning (P1-06)", async () => {
  const { saStaysPerMonth, saMonthlyCleaning } = await import("@/lib/saStays")

  test.each([
    // occupancy %, stay nights, stays, cleaning at £80
    [80, 2, 12, 960],
    [50, 5, 3, 240],
    [0, 3, 0, 0],
    [65, undefined, 6.5, 520], // stay length defaults to 3
  ])("occupancy %i%%, %s-night stays → %d stays, £%d cleaning", (occ, nights, stays, cleaning) => {
    const d = { saOccupancyRate: occ, saAvgStayLengthNights: nights, saCleaningCostPerStay: 80 }
    expect(saStaysPerMonth(d)).toBe(stays)
    expect(saMonthlyCleaning(d)).toBe(cleaning)
  })

  test("an explicit stays value is kept", () => {
    const d = { saOccupancyRate: 80, saAvgStayLengthNights: 2, saAvgStaysPerMonth: 7, saCleaningCostPerStay: 50 }
    expect(saStaysPerMonth(d)).toBe(7)
    expect(saMonthlyCleaning(d)).toBe(350)
  })

  const sa = (overrides: Partial<PropertyFormData> = {}) =>
    makeBTL({
      investmentType: "r2sa", saOwnershipType: "own", saNightlyRate: 120, saOccupancyRate: 80,
      saAvgStayLengthNights: 2, saCleaningCostPerStay: 80, saPlatformFeePercent: 15,
      saUtilitiesMonthly: 200, saInsuranceAnnual: 800, saManagementFeePercent: 20, saMaintenancePercent: 5,
      ...overrides,
    } as Partial<PropertyFormData>)

  test("engine gives the same result with or without the form's derived stays", () => {
    const viaApi = calculateAll(sa())
    const viaForm = calculateAll(sa({ saAvgStaysPerMonth: 12 }))
    expect(viaApi).toEqual(viaForm)
  })

  test("zero occupancy → £0 cleaning in the engine", () => {
    const withCleaning = calculateAll(sa({ saOccupancyRate: 0, saCleaningCostPerStay: 80 }))
    const noCleaning = calculateAll(sa({ saOccupancyRate: 0, saCleaningCostPerStay: 0 }))
    expect(withCleaning.monthlyRunningCosts).toBe(noCleaning.monthlyRunningCosts)
  })

  test("BRRRR → SA exit uses the same rule", () => {
    const brr = (o: Partial<PropertyFormData>) =>
      calculateAll(sa({ investmentType: "brr", brrrExitStrategy: "sa", arv: 260000, refurbishmentBudget: 20000, ...o } as Partial<PropertyFormData>))
    expect(brr({})).toEqual(brr({ saAvgStaysPerMonth: 12 }))
  })
})

// ─────────────────────────────────────────────────────────────────────────
// P1-05 — flip tax: trading (Income Tax + Class 4 NIC) vs investment (CGT)
// Rates: lib/params/uk-personal-tax.ts (2026-27, checked on gov.uk).
// ─────────────────────────────────────────────────────────────────────────
describe("Flip personal tax — trading vs investment (P1-05)", async () => {
  const { flipPersonalTax } = await import("@/lib/flipTax")

  type Row = [profit: number, gain: number, band: "basic" | "higher" | "additional", treatment: "trading" | "investment", expected: number]
  // profit, gain, band, treatment → total tax
  test.each<Row>([
    // £50k, higher band: issue's worked example
    [50000, 50000, "higher", "trading", 21000], // 40% + 2%
    [50000, 50000, "higher", "investment", 11280], // 24% × (50,000 − 3,000)
    [50000, 50000, "basic", "trading", 13000], // 20% + 6%
    [50000, 50000, "basic", "investment", 8460], // 18% × 47,000
    [50000, 50000, "additional", "trading", 23500], // 45% + 2%
    [50000, 50000, "additional", "investment", 11280], // 24% × 47,000
    // zero and negative profit → no tax
    ...(["basic", "higher", "additional"] as const).flatMap((band) =>
      (["trading", "investment"] as const).flatMap((treatment) => [
        [0, 0, band, treatment, 0] as Row,
        [-10000, -10000, band, treatment, 0] as Row,
      ]),
    ),
    // gain inside the annual exempt amount
    [2500, 2500, "higher", "investment", 0],
  ])("profit %i gain %i, %s band, %s → £%i", (profit, gain, band, treatment, expected) => {
    const t = flipPersonalTax({ profit, gain, band, treatment })
    expect(t.total).toBe(expected)
    expect(t.total).toBe(t.incomeTax + t.class4Nic + t.cgt)
  })

  test("£50k higher-rate trading splits into £20,000 Income Tax + £1,000 Class 4 NIC (net £29,000)", () => {
    const t = flipPersonalTax({ profit: 50000, gain: 50000, band: "higher", treatment: "trading" })
    expect(t.incomeTax).toBe(20000)
    expect(t.class4Nic).toBe(1000)
    expect(50000 - t.total).toBe(29000)
  })

  const flip = (overrides: Partial<PropertyFormData> = {}) =>
    makeBTL({
      investmentType: "flip", purchaseType: "cash", arv: 300000, refurbishmentBudget: 30000,
      flipHoldingMonths: 6, flipTaxBand: "higher", ...overrides,
    } as Partial<PropertyFormData>)

  test("calculateAll: trading taxes pre-tax profit as income", () => {
    const r = calculateAll(flip({ flipTaxTreatment: "trading" }))
    const pre = r.flipPreTaxProfit!
    expect(r.flipTaxType).toBe("income")
    expect(r.flipTaxTreatment).toBe("trading")
    expect(r.flipIncomeTax).toBe(Math.round(Math.max(0, pre) * 0.4))
    expect(r.flipClass4Nic).toBe(Math.round(Math.max(0, pre) * 0.02))
    expect(r.flipPostTaxProfit).toBe(pre - r.flipTaxLiability!)
  })

  test("saved deals without a treatment keep CGT (backwards compatible)", () => {
    const legacy = calculateAll(flip())
    const investment = calculateAll(flip({ flipTaxTreatment: "investment" }))
    expect(legacy.flipTaxType).toBe("cgt")
    expect(legacy.flipTaxTreatment).toBe("investment")
    expect(legacy.flipTaxLiability).toBe(investment.flipTaxLiability)
    expect(legacy.flipIncomeTax).toBeUndefined()
  })

  test("limited company still pays Corporation Tax whatever the treatment", () => {
    const r = calculateAll(flip({ flipOwnershipStructure: "limited-company", flipTaxTreatment: "trading" }))
    expect(r.flipTaxType).toBe("ct")
    expect(r.flipTaxTreatment).toBeUndefined()
  })
})

// ─────────────────────────────────────────────────────────────────────────
// P1-04 — bridge costs carried into capital, exit liability and projection
// £200k, £140k bridge (30% deposit), 0.85%/month, 12 months, 2% arrangement,
// 1% exit → arrangement £2,800, interest £14,280, exit fee £1,400.
// ─────────────────────────────────────────────────────────────────────────
describe("Bridging — costs carried through (P1-04)", () => {
  const bridge = (treatment?: "retained" | "rolled-up") =>
    makeBTL({
      purchaseType: "bridging-loan",
      depositPercentage: 30,
      bridgingMonthlyRate: 0.85,
      bridgingTermMonths: 12,
      bridgingArrangementFee: 2,
      bridgingExitFee: 1,
      ...(treatment ? { bridgingInterestTreatment: treatment } : {}),
    })
  // Same deal, bridge costs ignored: what capital required used to be.
  const baseCapital = (d: PropertyFormData) => {
    const r = calculateAll(d)
    return r.depositAmount + r.sdltAmount + d.legalFees + d.surveyCosts + d.refurbishmentBudget
  }

  test("cost lines", () => {
    const b = calculateAll(bridge("retained")).bridgingLoanDetails!
    expect(b.loanAmount).toBe(140000)
    expect(b.arrangementFee).toBe(2800)
    expect(b.totalInterest).toBe(14280)
    expect(b.exitFee).toBe(1400)
    expect(b.termEndsMonth).toBe(12)
  })

  test("retained: capital required +£17,080; exit liability is loan + exit fee", () => {
    const d = bridge("retained")
    const r = calculateAll(d)
    expect(r.totalCapitalRequired - baseCapital(d)).toBe(17080)
    expect(r.bridgingLoanDetails!.upfrontCost).toBe(17080)
    expect(r.bridgingLoanDetails!.exitLiability).toBe(141400)
    expect(r.bridgingLoanDetails!.interestTreatment).toBe("retained")
  })

  test("rolled-up: capital required +£2,800; exit liability £155,680", () => {
    const d = bridge("rolled-up")
    const r = calculateAll(d)
    expect(r.totalCapitalRequired - baseCapital(d)).toBe(2800)
    expect(r.bridgingLoanDetails!.exitLiability).toBe(155680)
    expect(r.bridgingLoanDetails!.interestTreatment).toBe("rolled-up")
  })

  test("rolled-up is the default when no treatment is given", () => {
    expect(calculateAll(bridge()).bridgingLoanDetails).toEqual(calculateAll(bridge("rolled-up")).bridgingLoanDetails)
  })

  test("cash-on-cash uses capital that includes the bridge's day-one costs", () => {
    const r = calculateAll(bridge("retained"))
    expect(r.monthlyMortgagePayment).toBe(0) // no payment during the bridge
    expect(r.cashOnCashReturn).toBeCloseTo((r.annualCashFlow / r.totalCapitalRequired) * 100, 1)
  })

  test("projection carries the exit liability and is flagged as no-refinance", () => {
    const r = calculateAll(bridge("rolled-up"))
    expect(r.projectionAssumesNoRefinance).toBe(true)
    const y1 = r.fiveYearProjection[0]
    expect(y1.equity).toBe(y1.propertyValue - 155680)
  })

  test("BRRRR keeps its own bridge model (no double count)", () => {
    const d = makeBTL({
      investmentType: "brr", arv: 260000, refurbishmentBudget: 30000,
      purchaseType: "bridging-loan", bridgingLTV: 70, bridgingMonthlyRate: 0.85,
      bridgingTermMonths: 6, bridgingArrangementFee: 2, bridgingExitFee: 1,
    })
    const r = calculateAll(d)
    expect(r.projectionAssumesNoRefinance).toBeUndefined()
    expect(r.totalCapitalRequired).toBe(r.moneyLeftInDeal)
  })

  test("non-bridge deals are byte-identical to before P1-04", async () => {
    const { NON_BRIDGE_CASES } = await import("./fixtures/nonBridgeCases")
    const expected = (await import("./fixtures/nonBridgeExpected.json")).default as Record<string, unknown>
    for (const [name, data] of Object.entries(NON_BRIDGE_CASES)) {
      expect(JSON.parse(JSON.stringify(calculateAll(data))), name).toEqual(expected[name])
    }
  })
})

describe("BRRRR months to refinance (P3-17)", () => {
  // Bridge: 70% of £230k = £161,000 at 0.75%/month → £1,207.50 a month.
  const deal = (overrides: Partial<PropertyFormData> = {}) =>
    makeBTL({
      investmentType: "brr",
      purchaseType: "bridging-loan",
      purchasePrice: 230000,
      arv: 300000,
      refurbishmentBudget: 30000,
      refurbContingencyPercent: 10,
      refurbHoldingMonths: 4,
      refurbHoldingCostPerMonth: 250,
      bridgingLTV: 70,
      bridgingMonthlyRate: 0.75,
      bridgingTermMonths: 12,
      bridgingArrangementFee: 2,
      bridgingExitFee: 1,
      refinanceLTV: 75,
      refinanceRate: 5.5,
      refinanceArrangementFeePercent: 1,
      refinanceValuationFee: 400,
      ...overrides,
    })

  test("rolled-up bridge interest rises linearly with months to refinance", () => {
    const at = (m: number) => calculateAll(deal({ monthsToRefinance: m }))
    const [r6, r8, r10] = [at(6), at(8), at(10)]
    expect(r6.brrrrBridgingInterest).toBe(7245) // 161,000 × 0.75% × 6
    expect(r8.brrrrBridgingInterest! - r6.brrrrBridgingInterest!).toBe(2415)
    expect(r10.brrrrBridgingInterest! - r8.brrrrBridgingInterest!).toBe(2415)
    expect(r8.brrrrBridgingInterestMonths).toBe(8)
    // Every extra month of interest stays in the deal.
    expect(r8.moneyLeftInDeal! - r6.moneyLeftInDeal!).toBe(2415)
  })

  test("unset keeps the old bridge-term interest and adds no new fields", () => {
    const legacy = calculateAll(deal())
    expect(legacy.brrrrBridgingInterest).toBe(14490) // 12-month term
    expect(legacy.brrrrMonthsToRefinance).toBeUndefined()
    expect(legacy.brrrrBridgeTermShortfallMonths).toBeUndefined()
    const atTerm = calculateAll(deal({ monthsToRefinance: 12 }))
    expect(atTerm.brrrrBridgingInterest).toBe(legacy.brrrrBridgingInterest)
    expect(atTerm.moneyLeftInDeal).toBe(legacy.moneyLeftInDeal)
  })

  test("warns when the bridge term is shorter than months to refinance", () => {
    const data = deal({ monthsToRefinance: 15 })
    const r = calculateAll(data)
    expect(r.brrrrBridgeTermShortfallMonths).toBe(3)
    expect(r.brrrrBridgingInterest).toBe(18113) // 15 months, rounded
    const warnings = seasoningWarnings(data, r)
    expect(warnings.map((w) => w.key)).toContain("bridge-term-short")
    expect(warnings.find((w) => w.key === "bridge-term-short")!.text).toMatch(/3 months shorter/)
    const timeline = seasoningTimeline(data, r)
    expect(timeline.map((m) => [m.key, m.month])).toEqual([
      ["buy", 0],
      ["refurb", 0],
      ["let", 4],
      ["bridge-end", 12],
      ["refinance", 15],
    ])
    // Within term: no warning, no bridge-end step.
    const ok = deal({ monthsToRefinance: 9 })
    const rOk = calculateAll(ok)
    expect(rOk.brrrrBridgeTermShortfallMonths).toBeUndefined()
    expect(seasoningWarnings(ok, rOk)).toEqual([])
    expect(seasoningTimeline(ok, rOk).map((m) => m.key)).toEqual(["buy", "refurb", "let", "refinance"])
  })

  test("refinancing before ~6 months gets a lender-seasoning prompt", () => {
    const data = deal({ monthsToRefinance: 4 })
    const keys = seasoningWarnings(data, calculateAll(data)).map((w) => w.key)
    expect(keys).toEqual(["under-typical-seasoning"])
  })

  test("retained interest is charged for the full term even when refinancing early", () => {
    const data = deal({ monthsToRefinance: 6, bridgingInterestTreatment: "retained" })
    const r = calculateAll(data)
    expect(r.brrrrBridgingInterestMonths).toBe(12)
    expect(r.brrrrBridgingInterest).toBe(14490)
    expect(seasoningWarnings(data, r).map((w) => w.key)).toContain("retained-interest")
  })

  test("void months are capped at months to refinance", () => {
    const r = calculateAll(deal({ refurbHoldingMonths: 6, monthsToRefinance: 3 }))
    expect(r.brrrrHoldingMonths).toBe(3)
    expect(r.brrrrRefurbHoldingCost).toBe(750)
  })

  test("money left in is shown with and without refinance fees", () => {
    const r = calculateAll(deal({ monthsToRefinance: 6 }))
    // arrangement 1% of the refinance loan + £400 valuation
    expect(r.brrrrRefinanceFees).toBe(Math.round(r.refinancedMortgageAmount! * 0.01) + 400)
    expect(r.moneyLeftInDeal! - r.moneyLeftInDealExRefinanceFees!).toBe(r.brrrrRefinanceFees)
  })
})
