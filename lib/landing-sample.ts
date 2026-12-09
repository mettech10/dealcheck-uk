/**
 * The home page's sample deal.
 *
 * The hero loop and the "Watch a deal come alive" band show one worked
 * example. Its inputs live here, and every figure shown is computed from
 * them by the real engine (calculateAll + scoreDeal), so the sample can
 * never drift from what the analyser would say. The inputs are an
 * illustration, not a real listing; the page labels them as such.
 *
 * Pure module: no React.
 */
import { calculateAll } from "@/lib/calculations"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { scoreDeal } from "@/lib/dealScoring"
import type { PropertyFormData } from "@/lib/types"

export const SAMPLE_ADDRESS = "14 Beresford Road, Manchester M13"
export const SAMPLE_SHORT = "3-bed terrace, Manchester M13"

export const SAMPLE_INPUTS: PropertyFormData = {
  address: SAMPLE_ADDRESS,
  postcode: "M13 0AA",
  purchasePrice: 215000,
  propertyType: "house",
  propertyTypeDetail: "terraced",
  investmentType: "brr",
  bedrooms: 3,
  condition: "cosmetic",
  buyerType: "additional",
  refurbishmentBudget: 30000,
  legalFees: 1800,
  surveyCosts: 700,
  purchaseType: "cash",
  depositPercentage: 25,
  interestRate: 5,
  mortgageTerm: 25,
  mortgageType: "interest-only",
  arv: 290000,
  arvBasis: "comparables",
  brrrExitStrategy: "btl",
  refinanceLTV: 75,
  refinanceRate: 5,
  refinanceTermYears: 25,
  monthlyRent: 1650,
  annualRentIncrease: 3,
  capitalGrowthRate: 4,
  voidWeeks: 2,
  managementFeePercent: 10,
  insurance: 350,
  maintenance: 0,
  maintenancePercent: 8,
  groundRent: 0,
  bills: 0,
} as PropertyFormData

export function sampleDeal() {
  const results = calculateAll(SAMPLE_INPUTS)
  const score = scoreDeal(buildScoringInput(SAMPLE_INPUTS, results, undefined))
  return { inputs: SAMPLE_INPUTS, results, score }
}
