/**
 * Metric definitions (P3-15): one map behind every info popover and the
 * results-page glossary.
 *
 * Each entry carries the formula in words and, where the number is
 * derived, a `compute` that mirrors the engine. The test suite runs
 * `compute` against calculateAll and fails if a formula drifts from the
 * code, so the words shown to users stay true.
 */
import { yieldOnTotalCostOf } from "./calculations"
import { complianceTotal } from "./compliance"
import type { CalculationResults, PropertyFormData } from "./types"

export type MetricId =
  | "purchasePrice"
  | "sdlt"
  | "totalAcquisition"
  | "totalCapital"
  | "monthlyRent"
  | "grossYield"
  | "netYield"
  | "yieldAfterFinance"
  | "yieldOnTotalCost"
  | "monthlyCashFlow"
  | "cashOnCash"
  | "fiveYearRoi"
  | "flipGrossProfit"
  | "flipNetProfit"
  | "flipRoi"
  | "flipFinanceCosts"
  | "flipSellingCosts"
  | "saMonthlyRevenue"
  | "saMonthlyNetProfit"
  | "saAnnualRevenue"
  | "saBreakEvenOccupancy"
  | "saRevenueToRent"

export interface MetricDefinition {
  label: string
  /** One-sentence meaning. */
  meaning: string
  /** The calculation in words, matching the code. */
  formula: string
  /** What it includes / excludes, and when to use it. */
  basis: string
  /** Mirrors the engine. Null where the metric doesn't apply. */
  compute?: (data: PropertyFormData, results: CalculationResults) => number | null
}

/** Rental yields apply where a property is bought and let. */
const isLetPurchase = (d: PropertyFormData) =>
  d.investmentType === "btl" || d.investmentType === "hmo" || d.investmentType === "brr" ||
  (d.investmentType === "r2sa" && d.saOwnershipType === "own")
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10000) / 100 : 0)
const contractMonthlyRent = (data: PropertyFormData) => data.monthlyRent || 0
/** Rent after void weeks, as the engine computes it (whole pounds a year). */
const annualRentAfterVoids = (data: PropertyFormData) =>
  Math.round(contractMonthlyRent(data) * 12 * ((52 - (data.voidWeeks || 0)) / 52))

export const METRIC_DEFINITIONS: Record<MetricId, MetricDefinition> = {
  purchasePrice: {
    label: "Purchase price",
    meaning: "The price you pay for the property.",
    formula: "As entered.",
    basis: "Excludes stamp duty, fees and works.",
  },
  sdlt: {
    label: "SDLT / LTT / LBTT",
    meaning: "Transaction tax on the purchase for the property's nation.",
    formula: "Banded rates on the price, including any additional-property and non-resident surcharges.",
    basis: "Rates come from the versioned tax parameters with their gov.uk / gov.wales / revenue.scot sources.",
    compute: (_d, r) => r.sdltAmount,
  },
  totalAcquisition: {
    label: "Total acquisition cost",
    meaning: "Everything it costs to buy and prepare the property, however it is funded.",
    formula: "Purchase price + SDLT + legal fees + survey + refurbishment + pre-let compliance (+ SA setup for serviced accommodation).",
    basis: "Before any mortgage. Used as the denominator for yield on total cost.",
    compute: (d, r) =>
      !isLetPurchase(d)
        ? null
        : d.purchasePrice + r.sdltAmount + d.legalFees + d.surveyCosts + d.refurbishmentBudget +
          complianceTotal(d) + (d.investmentType === "r2sa" ? d.saSetupCosts || 5000 : 0),
  },
  totalCapital: {
    label: "Total capital required",
    meaning: "The cash you put in.",
    formula: "Deposit + SDLT + legal fees + survey + refurbishment + pre-let compliance. BRRRR: money left in after the refinance.",
    basis: "Excludes the borrowed part of the price.",
    // Plain purchase (mortgage or cash). A bridge adds its day-one costs; BRRRR reports money left in.
    compute: (d, r) =>
      (d.investmentType === "btl" || d.investmentType === "hmo") && d.purchaseType !== "bridging-loan"
        ? r.depositAmount + r.sdltAmount + d.legalFees + d.surveyCosts + d.refurbishmentBudget + complianceTotal(d)
        : null,
  },
  monthlyRent: {
    label: "Monthly rent",
    meaning: "Contract rent before voids. HMO: rooms × rent per room.",
    formula: "As entered.",
    basis: "Gross yield uses this; net figures allow for void weeks.",
  },
  grossYield: {
    label: "Gross yield",
    meaning: "Rent as a share of the price, before any costs.",
    formula: "Annual contract rent ÷ purchase price × 100.",
    basis: "No voids, running costs, fees or finance. Good for quick comparisons; flatters high-cost properties.",
    compute: (d) => (isLetPurchase(d) ? pct(contractMonthlyRent(d) * 12, d.purchasePrice) : null),
  },
  netYield: {
    label: "Net yield (before finance)",
    meaning: "What the rent earns on the price after running the property.",
    formula: "(Annual rent after void weeks − annual running costs) ÷ purchase price × 100.",
    basis: "Running costs = management, maintenance, insurance, ground rent, service charge and bills, excluding mortgage. Comparable across buyers however they fund.",
    compute: (d, r) => (isLetPurchase(d) ? pct(annualRentAfterVoids(d) - r.annualRunningCosts, d.purchasePrice) : null),
  },
  yieldAfterFinance: {
    label: "Yield after finance",
    meaning: "Net yield once mortgage payments are also paid.",
    formula: "(Annual rent after void weeks − running costs − annual mortgage cost) ÷ purchase price × 100.",
    basis: "Depends on your deposit and rate; for BRRRR uses the refinanced mortgage.",
    compute: (d, r) =>
      isLetPurchase(d) ? pct(annualRentAfterVoids(d) - r.annualRunningCosts - r.annualMortgageCost, d.purchasePrice) : null,
  },
  yieldOnTotalCost: {
    label: "Yield on total cost",
    meaning: "Net rent as a share of everything it cost to buy and prepare the property.",
    formula: "(Annual rent after void weeks − annual running costs) ÷ total acquisition cost × 100.",
    basis: "Like net yield, but the denominator adds SDLT, fees, refurbishment and compliance — the fairer test of a refurb deal.",
    compute: (d, r) => (isLetPurchase(d) ? yieldOnTotalCostOf(r) : null),
  },
  monthlyCashFlow: {
    label: "Monthly cash flow",
    meaning: "What is left each month after every cost, including the mortgage.",
    formula: "Monthly rent after voids − running costs − mortgage payment.",
    basis: "Before income or corporation tax.",
    compute: (_d, r) => Math.round((r.monthlyIncome - r.monthlyExpenses) * 100) / 100,
  },
  cashOnCash: {
    label: "Cash-on-cash ROI",
    meaning: "Yearly cash flow as a return on the cash you put in.",
    formula: "(Monthly cash flow × 12) ÷ total capital required × 100.",
    basis: "Before tax and ignoring capital growth. BRRRR: on money left in after the refinance.",
    compute: (_d, r) => pct(r.annualCashFlow, r.totalCapitalRequired),
  },
  fiveYearRoi: {
    label: "5-year ROI",
    meaning: "Total return over five years on the cash you put in.",
    formula: "Year-5 total return (cumulative cash flow + equity from growth) ÷ total capital required × 100.",
    basis: "Uses your capital growth and rent increase assumptions; before tax and selling costs.",
    compute: (_d, r) => {
      const y5 = r.fiveYearProjection?.[r.fiveYearProjection.length - 1]
      return y5 && r.totalCapitalRequired > 0 ? (y5.totalReturn / r.totalCapitalRequired) * 100 : null
    },
  },
  flipGrossProfit: {
    label: "Gross profit (flip)",
    meaning: "Sale price minus what you paid and the refurb budget.",
    formula: "ARV − purchase price − refurbishment budget.",
    basis: "Ignores SDLT, fees, contingency, holding, finance, selling costs and tax.",
    compute: (d, r) => (d.investmentType === "flip" ? (d.arv || d.purchasePrice) - d.purchasePrice - (r.flipRefurbBudget ?? 0) : null),
  },
  flipNetProfit: {
    label: "Net profit (flip, pre-tax)",
    meaning: "Profit after every project cost, before tax.",
    formula: "ARV − acquisition (incl. SDLT) − refurb + contingency − holding − finance − selling costs.",
    basis: "Before CGT, income tax or corporation tax.",
    compute: (d, r) =>
      d.investmentType === "flip"
        ? Math.round(
            (d.arv || d.purchasePrice) - (r.flipAcquisitionCost ?? 0) - (r.flipRefurbTotal ?? 0) -
              (r.flipHoldingCostsTotal ?? 0) - (r.flipFinanceTotal ?? 0) - (r.flipExitCostsTotal ?? 0),
          ) || 0
        : null,
  },
  flipRoi: {
    label: "Flip ROI (pre-tax)",
    meaning: "Pre-tax profit as a return on the cash you put in.",
    formula: "Pre-tax profit ÷ total capital invested × 100.",
    basis: "Capital invested = deposit + SDLT + fees + refurb + holding + finance + selling costs.",
    compute: (d, r) => (d.investmentType === "flip" ? pct(r.flipPreTaxProfit ?? 0, r.flipTotalCapitalInvested ?? 0) : null),
  },
  flipFinanceCosts: {
    label: "Finance costs (flip)",
    meaning: "Cost of borrowing over the holding period.",
    formula: "Bridging: interest + arrangement + exit fees. Mortgage: monthly payment × holding months.",
    basis: "Zero for a cash purchase.",
    compute: (d, r) => (d.investmentType === "flip" ? r.flipFinanceTotal ?? 0 : null),
  },
  flipSellingCosts: {
    label: "Selling costs (flip)",
    meaning: "Cost of selling at the ARV.",
    formula: "Agent fee (% of ARV) + sale legal fees + marketing.",
    basis: "As entered or the form defaults.",
    compute: (d, r) => (d.investmentType === "flip" ? (r.flipAgentFee ?? 0) + (d.flipSaleLegalFees ?? 1500) + (r.flipMarketingCosts ?? 0) : null),
  },
  saMonthlyRevenue: {
    label: "Monthly revenue (SA)",
    meaning: "Expected booking income per month.",
    formula: "Nightly rate × 30 nights × occupancy %.",
    basis: "Before platform, cleaning and running costs.",
    compute: (d, r) => (d.investmentType === "r2sa" ? r.monthlyIncome : null),
  },
  saMonthlyNetProfit: {
    label: "Monthly net profit (SA)",
    meaning: "Revenue left after every monthly cost.",
    formula: "Monthly revenue − platform fees − cleaning − management − utilities − other running costs − rent or mortgage.",
    basis: "Before tax.",
    compute: (d, r) => (d.investmentType === "r2sa" ? Math.round((r.monthlyIncome - r.monthlyExpenses) * 100) / 100 : null),
  },
  saAnnualRevenue: {
    label: "Annual revenue (SA)",
    meaning: "Monthly revenue over a year.",
    formula: "Monthly revenue × 12.",
    basis: "Assumes the same occupancy all year unless seasonality is modelled.",
    compute: (d, r) => (d.investmentType === "r2sa" ? Math.round(r.monthlyIncome * 12) : null),
  },
  saBreakEvenOccupancy: {
    label: "Break-even occupancy (SA)",
    meaning: "Occupancy needed to cover every monthly cost.",
    formula: "Monthly costs ÷ (nightly rate × 30) × 100.",
    basis: "Below this occupancy the unit loses money.",
    compute: (d, r) =>
      d.investmentType === "r2sa" && (d.saNightlyRate ?? 0) > 0 ? (r.monthlyExpenses / ((d.saNightlyRate ?? 0) * 30)) * 100 : null,
  },
  saRevenueToRent: {
    label: "Revenue : rent (SA)",
    meaning: "How many times the revenue covers the rent you pay the owner.",
    formula: "Monthly revenue ÷ monthly lease rent.",
    basis: "2.0× or more leaves room for costs and voids.",
    compute: (d, r) => {
      const lease = d.saMonthlyLease || d.monthlyRent || 0
      return d.investmentType === "r2sa" && lease > 0 ? r.monthlyIncome / lease : null
    },
  },
}

