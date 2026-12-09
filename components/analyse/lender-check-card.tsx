"use client"

import { AlertTriangle, CheckCircle2, Landmark } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { lenderCheckFor } from "@/lib/lending/lenderCheck"
import { ICR_SOURCE_URL } from "@/lib/lending/icr"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

const gbp = (n: number | null | undefined) =>
  n == null ? "—" : `£${Math.round(n).toLocaleString("en-GB")}`
const pct = (n: number | null | undefined, dp = 2) => (n == null ? "—" : `${n.toFixed(dp)}%`)

/**
 * "Lender check" (P2-04): ICR at the lender's stressed rate vs the required
 * ratio, max loan by ICR vs LTV and the rent needed for the assumed loan.
 * Renders nothing where there is no BTL mortgage (cash/bridge, flip,
 * development, SA).
 */
export function LenderCheckCard({ data, results }: { data: PropertyFormData; results: CalculationResults }) {
  const c = lenderCheckFor(data, results)
  if (!c) return null
  const fails = !c.passes
  const borrowerLabel =
    c.borrower === "higher_additional" ? "higher/additional-rate" : c.borrower === "limited_company" ? "limited company" : "basic-rate"
  const rows: Array<[string, string]> = [
    ["ICR at stressed rate", `${pct(c.icrActualPct)} vs ${Math.round(c.requiredIcr * 100)}% required (${borrowerLabel})`],
    [
      "Stress rate used",
      `${pct(c.stressRate * 100)} ${c.stressBasis === "pay_rate_5yr_fix" ? "(5-year fix: pay rate)" : "(higher of 5.5% or pay rate + 2pp)"}`,
    ],
    [c.basis === "refinance" ? "Refinance loan assumed" : "Loan assumed", gbp(c.loan)],
    ["Max loan by ICR", gbp(c.maxLoanIcr)],
    [`Max loan by LTV (${Math.round((c.maxLoanLtv / (c.basis === "refinance" ? Number(data.arv) : data.purchasePrice)) * 100)}%)`, gbp(c.maxLoanLtv)],
    ["Rent needed for this loan", `${gbp(c.rentNeededPcm)}/mo`],
  ]
  return (
    <Card data-testid="lender-check" className={fails ? "border-amber-500/50" : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Landmark className="size-4 text-muted-foreground" aria-hidden />
          Lender check
          <span
            className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
              fails ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {fails ? <AlertTriangle className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />}
            {c.verdict}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {fails && (
          <p className="mb-1 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            At the stressed rate the rent doesn&apos;t cover the interest by {Math.round(c.requiredIcr * 100)}%, so a
            lender is unlikely to lend {gbp(c.loan)}. The maximum by ICR is {gbp(c.maxLoanIcr)}.
          </p>
        )}
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 border-b border-border/30 py-1.5 last:border-0">
            <span className="text-muted-foreground">{k}</span>
            <span className="text-right font-medium text-foreground">{v}</span>
          </div>
        ))}
        <p className="mt-2 text-xs text-muted-foreground">
          Lender practice under PRA SS13/16; lenders vary.{" "}
          <a href={ICR_SOURCE_URL} target="_blank" rel="noreferrer" className="underline">
            Source
          </a>
        </p>
      </CardContent>
    </Card>
  )
}
