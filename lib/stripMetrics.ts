/**
 * Key-metrics strip content (moved from analysis-results.tsx for P3-15 so
 * it can be tested). Every item carries a MetricId whose definition —
 * meaning, formula, basis — backs the info popover.
 */
import { formatCurrency, formatPercent, yieldAfterFinanceOf, yieldOnTotalCostOf } from "./calculations"
import type { MetricId } from "./metricDefinitions"
import type { CalculationResults, PropertyFormData } from "./types"

export interface StripMetric {
  id: MetricId
  label: string
  value: string
  sub?: string
  /** true → success tint, false → destructive tint, undefined → plain */
  positive?: boolean
}

// Strategy-aware metric list for the horizontal key-metrics strip. Only
// metrics that make sense for the active strategy are emitted; anything
// dropped is reported in `omissions` so the layout logger can surface it.
export function buildStripMetrics(
  data: PropertyFormData,
  results: CalculationResults,
): { items: StripMetric[]; omissions: string[] } {
  const omissions: string[] = []
  const strategy = data.investmentType

  if (strategy === "development") {
    omissions.push(
      "key-metrics-strip: development metrics covered by the feasibility panel",
    )
    return { items: [], omissions }
  }

  if (strategy === "flip") {
    omissions.push("monthly-rent/yield strip metrics: not applicable to flip")
    return {
      items: [
        { id: "purchasePrice", label: "Purchase Price", value: formatCurrency(data.purchasePrice) },
        { id: "sdlt", label: results.sdltTaxName ?? "SDLT", value: formatCurrency(results.sdltAmount) },
        { id: "totalCapital", label: "Total Capital", value: formatCurrency(results.totalCapitalRequired) },
        {
          id: "flipGrossProfit",
          label: "Gross Profit",
          value: formatCurrency(results.flipGrossProfit ?? 0),
          positive: (results.flipGrossProfit ?? 0) >= 0,
        },
        {
          id: "flipNetProfit",
          label: "Net Profit",
          value: formatCurrency(results.flipNetProfit ?? 0),
          positive: (results.flipNetProfit ?? 0) >= 0,
        },
        {
          id: "flipRoi",
          label: "Flip ROI",
          value: formatPercent(results.flipROI ?? 0),
          positive: (results.flipROI ?? 0) >= 20,
        },
        { id: "flipFinanceCosts", label: "Finance Costs", value: formatCurrency(results.flipFinanceCosts ?? 0) },
        { id: "flipSellingCosts", label: "Selling Costs", value: formatCurrency(results.flipSellingCosts ?? 0) },
      ],
      omissions,
    }
  }

  if (strategy === "r2sa") {
    const isOwned = data.saOwnershipType === "own"
    const monthlyRevenue = results.monthlyIncome
    const occ = data.saOccupancyRate ?? 0
    const items: StripMetric[] = [
      {
        id: "saMonthlyRevenue",
        label: "Monthly Revenue",
        value: formatCurrency(monthlyRevenue),
        sub: occ > 0 ? `At ${occ}% occupancy` : undefined,
        positive: monthlyRevenue > 0,
      },
      {
        id: "saMonthlyNetProfit",
        label: "Monthly Net Profit",
        value: formatCurrency(results.monthlyCashFlow),
        positive: results.monthlyCashFlow >= 0,
      },
      { id: "saAnnualRevenue", label: "Annual Revenue", value: formatCurrency(Math.round(monthlyRevenue * 12)) },
      { id: "totalCapital", label: "Total Capital", value: formatCurrency(results.totalCapitalRequired) },
    ]
    if (isOwned) {
      items.push(
        { id: "purchasePrice", label: "Purchase Price", value: formatCurrency(data.purchasePrice) },
        { id: "sdlt", label: results.sdltTaxName ?? "SDLT", value: formatCurrency(results.sdltAmount) },
        {
          id: "grossYield",
          label: "Gross Yield",
          value: formatPercent(results.grossYield),
          positive: results.grossYield >= 8,
        },
        {
          id: "yieldAfterFinance",
          label: "Yield After Finance",
          value: formatPercent(yieldAfterFinanceOf(results)),
          positive: yieldAfterFinanceOf(results) >= 4,
        },
        {
          id: "yieldOnTotalCost",
          label: "Yield on Total Cost",
          value: formatPercent(yieldOnTotalCostOf(results)),
          positive: yieldOnTotalCostOf(results) >= 5,
        },
      )
    } else {
      const nightly = data.saNightlyRate ?? 0
      const breakevenOcc =
        nightly > 0 ? ((results.monthlyExpenses ?? 0) / (nightly * 30)) * 100 : 0
      const leaseRent = data.saMonthlyLease || data.monthlyRent || 0
      const revToRent = leaseRent > 0 ? monthlyRevenue / leaseRent : 0
      items.push(
        {
          id: "saBreakEvenOccupancy",
          label: "Break-even Occ.",
          value:
            breakevenOcc > 0 && breakevenOcc < 200
              ? `${breakevenOcc.toFixed(1)}%`
              : "—",
          sub: "Min to cover all costs",
          positive: breakevenOcc > 0 && breakevenOcc < occ,
        },
        {
          id: "saRevenueToRent",
          label: "Revenue : Rent",
          value: revToRent > 0 ? `${revToRent.toFixed(2)}×` : "—",
          sub: "Target 2.0× or better",
          positive: revToRent >= 2,
        },
      )
      omissions.push(
        "purchase-price/SDLT/yield strip metrics: rent-to-SA has no purchase",
      )
    }
    return { items, omissions }
  }

  // Standard rental strategies — BTL, BRRRR, HMO
  const y5 = results.fiveYearProjection[results.fiveYearProjection.length - 1]
  const fiveYrRoi =
    y5 && results.totalCapitalRequired > 0
      ? (y5.totalReturn / results.totalCapitalRequired) * 100
      : undefined
  return {
    items: [
      { id: "purchasePrice", label: "Purchase Price", value: formatCurrency(data.purchasePrice) },
      { id: "sdlt", label: results.sdltTaxName ?? "SDLT", value: formatCurrency(results.sdltAmount) },
      { id: "totalAcquisition", label: "Total Acquisition", value: formatCurrency(results.totalPurchaseCost) },
      { id: "monthlyRent", label: "Monthly Rent", value: formatCurrency(data.monthlyRent) },
      {
        id: "grossYield",
          label: "Gross Yield",
        value: formatPercent(results.grossYield),
        positive: results.grossYield >= 6,
      },
      {
        id: "yieldAfterFinance",
          label: "Yield After Finance",
        value: formatPercent(yieldAfterFinanceOf(results)),
        positive: yieldAfterFinanceOf(results) >= 4,
      },
      {
        id: "yieldOnTotalCost",
        label: "Yield on Total Cost",
        value: formatPercent(yieldOnTotalCostOf(results)),
        positive: yieldOnTotalCostOf(results) >= 5,
      },
      {
        id: "monthlyCashFlow",
        label: "Monthly Cash Flow",
        value: formatCurrency(results.monthlyCashFlow),
        positive: results.monthlyCashFlow >= 0,
      },
      fiveYrRoi !== undefined
        ? {
            id: "fiveYearRoi",
            label: "5-Yr ROI",
            value: formatPercent(fiveYrRoi),
            positive: fiveYrRoi >= 0,
          }
        : {
            id: "cashOnCash",
            label: "Cash-on-Cash",
            value: formatPercent(results.cashOnCashReturn),
            positive: results.cashOnCashReturn >= 5,
          },
    ],
    omissions,
  }
}

/** Metrics shown for a strategy (strip + returns blocks), for the glossary. */
export function glossaryFor(strategy: PropertyFormData["investmentType"]): MetricId[] {
  switch (strategy) {
    case "development":
      return []
    case "flip":
      return ["purchasePrice", "sdlt", "totalCapital", "flipGrossProfit", "flipNetProfit", "flipRoi", "flipFinanceCosts", "flipSellingCosts"]
    case "r2sa":
      return [
        "saMonthlyRevenue", "saMonthlyNetProfit", "saAnnualRevenue", "totalCapital", "saBreakEvenOccupancy", "saRevenueToRent",
        "purchasePrice", "sdlt", "grossYield", "netYield", "yieldAfterFinance", "yieldOnTotalCost", "cashOnCash",
      ]
    default:
      return [
        "purchasePrice", "sdlt", "totalAcquisition", "totalCapital", "monthlyRent", "grossYield", "netYield",
        "yieldAfterFinance", "yieldOnTotalCost", "monthlyCashFlow", "cashOnCash", "fiveYearRoi",
      ]
  }
}
