import type { ProjectionInput } from "@/lib/projection"

const base = {
  annualIncome: 12000 * (50 / 52), // £1,000 pcm, 2 void weeks
  rentLinkedCosts: 1200, // 10% management on contract rent
  otherCosts: 1500, // insurance, maintenance, ground rent…
  termYears: 25,
  rentGrowthPct: 3,
  costGrowthPct: 2.5,
  capitalGrowthPct: 4,
}

const loanCase = (ltv: number, type: "repayment" | "interest-only"): ProjectionInput => ({
  ...base,
  value0: 200000,
  loan: 200000 * (ltv / 100),
  annualRate: 5,
  mortgageType: type,
  capitalInvested: 200000 * (1 - ltv / 100) + 10000,
})

/** Inputs for __tests__/fixtures/projection_golden.json. Shared with Flask (P1-08). */
export const PROJECTION_CASES: Record<string, ProjectionInput> = {
  repayment_ltv75: loanCase(75, "repayment"),
  interest_only_ltv75: loanCase(75, "interest-only"),
  repayment_ltv60: loanCase(60, "repayment"),
  repayment_ltv85: loanCase(85, "repayment"),
  interest_only_ltv60: loanCase(60, "interest-only"),
  interest_only_ltv85: loanCase(85, "interest-only"),
  zero_growth_repayment: { ...loanCase(75, "repayment"), rentGrowthPct: 0, costGrowthPct: 0, capitalGrowthPct: 0 },
  cash: { ...loanCase(0, "repayment"), loan: 0 },
  brrrr_refinance: {
    ...base,
    value0: 260000, // ARV
    loan: 195000, // 75% of ARV at refinance
    annualRate: 5.5,
    mortgageType: "interest-only",
    capitalInvested: 18000, // money left in
  },
}
