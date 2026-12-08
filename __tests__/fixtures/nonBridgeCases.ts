import type { PropertyFormData } from "@/lib/types"

const base = {
  address: "Test Property", postcode: "M14 5AA", purchasePrice: 200000, propertyType: "house",
  investmentType: "btl", bedrooms: 3, condition: "good", buyerType: "additional",
  refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500, purchaseType: "mortgage",
  depositPercentage: 25, interestRate: 5.0, mortgageTerm: 25, mortgageType: "interest-only",
  monthlyRent: 950, voidWeeks: 2, managementFeePercent: 10, insurance: 300, maintenance: 0,
  maintenancePercent: 10, groundRent: 0, bills: 150, annualRentIncrease: 2, capitalGrowthRate: 4,
} as unknown as PropertyFormData

/** Deals that never touch the bridging branch. P1-04 must leave them byte-identical. */
export const NON_BRIDGE_CASES: Record<string, PropertyFormData> = {
  btlMortgage: base,
  btlRepayment: { ...base, mortgageType: "repayment" },
  btlCash: { ...base, purchaseType: "cash" },
  hmo: { ...base, investmentType: "hmo", roomCount: 5, avgRoomRate: 550, monthlyRent: 2750, hmoLicenceCost: 1000 } as PropertyFormData,
  brrMortgage: { ...base, investmentType: "brr", arv: 260000, refurbishmentBudget: 30000 } as PropertyFormData,
  flipCash: { ...base, investmentType: "flip", purchaseType: "cash", arv: 270000, refurbishmentBudget: 35000, flipHoldingMonths: 6 } as PropertyFormData,
}
