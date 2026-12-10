"use client"

import { Receipt } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`

/**
 * "Purchase & finance costs" (P2-07): itemises the cash needed on day one,
 * including mortgage product, broker, valuation and lender legal fees. A
 * product fee added to the loan is listed but not counted in cash needed.
 * Renders only where a purchase mortgage applies (results.mortgageCosts).
 */
export function PurchaseCostsCard({ data, results }: { data: PropertyFormData; results: CalculationResults }) {
  const m = results.mortgageCosts
  if (!m) return null
  const rows: Array<[string, number]> = [
    ["Deposit", results.depositAmount],
    [results.sdltTaxName ?? "Stamp Duty", results.sdltAmount],
    ["Legal fees (yours)", data.legalFees],
    ["Survey", data.surveyCosts],
    ["Refurbishment", data.refurbishmentBudget],
  ]
  if (!m.productFeeAddedToLoan) rows.push(["Mortgage product fee", m.productFee])
  rows.push(["Broker fee", m.brokerFee], ["Valuation fee", m.valuationFee], ["Lender legal fees", m.lenderLegalFees])
  const listed = rows.reduce((s, [, v]) => s + (Number(v) || 0), 0)
  const other = Math.round(results.totalCapitalRequired - listed)
  if (other > 0) rows.push(["Other set-up costs", other])

  return (
    <Card data-testid="purchase-costs">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Receipt className="size-4 text-muted-foreground" aria-hidden />
          Purchase &amp; finance costs
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {rows
          .filter(([label, v]) => v > 0 || label === "Deposit")
          .map(([label, v]) => (
            <div key={label} className="flex items-center justify-between gap-3 border-b border-border/30 py-1.5">
              <span className="text-muted-foreground">{label}</span>
              <span className="font-medium tabular-nums text-foreground">{gbp(v)}</span>
            </div>
          ))}
        <div className="flex items-center justify-between gap-3 pt-1.5">
          <span className="font-semibold text-foreground">Total cash needed</span>
          <span className="font-semibold tabular-nums text-foreground">{gbp(results.totalCapitalRequired)}</span>
        </div>
        {m.productFeeAddedToLoan && m.productFee > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            Product fee of {gbp(m.productFee)} added to the loan: the mortgage is {gbp(results.mortgageAmount)} and
            interest is charged on the fee. It isn&apos;t in the cash needed above.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
