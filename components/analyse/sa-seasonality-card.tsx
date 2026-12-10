"use client"

import { CalendarRange, ExternalLink } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SA_RULES_SOURCE, saRevenueRange } from "@/lib/saSeasonality"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

const gbp = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/**
 * SA revenue model (P3-05): seasonal curve or a visible "flat assumption"
 * badge, low / base / high from comparables, platform fee and a rules
 * reminder. Renders only for SA results (results.saRevenueBasis set).
 */
export function SaSeasonalityCard({
  data,
  results,
  comps,
}: {
  data: PropertyFormData
  results: CalculationResults
  comps?: Array<{ occupancyPct: number; adr: number }> | null
}) {
  if (!results.saRevenueBasis) return null
  const seasonal = results.saRevenueBasis === "seasonal" ? results.saSeasonality : undefined
  const platformPct = data.saPlatformFeePercent ?? 15
  const pctCosts = (platformPct + (data.saManagementFeePercent ?? 20) + (data.saMaintenancePercent ?? 5)) / 100
  const fixedMonthly = results.monthlyExpenses - pctCosts * results.monthlyIncome
  const range = comps ? saRevenueRange(comps, { pctCosts, fixedMonthly }) : null
  const maxMonth = seasonal ? Math.max(...seasonal.months.map((m) => m.revenue), 1) : 1

  return (
    <Card data-testid="sa-seasonality">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <CalendarRange className="size-4 text-muted-foreground" aria-hidden />
          SA revenue model
          <span
            className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${
              seasonal ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
            }`}
          >
            {seasonal ? "Seasonal (monthly curve)" : "Flat assumption"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {seasonal ? (
          <div>
            <div className="flex h-24 items-end gap-1" aria-label="Revenue by month">
              {seasonal.months.map((m) => (
                <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className={`w-full rounded-t ${m.filled ? "bg-muted-foreground/30" : "bg-primary/70"}`}
                    style={{ height: `${Math.max(4, (m.revenue / maxMonth) * 80)}px` }}
                    title={`${MONTHS[m.month - 1]}: ${gbp(m.revenue)}`}
                  />
                  <span className="text-[10px] text-muted-foreground">{MONTHS[m.month - 1][0]}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {gbp(seasonal.annual)} a year (Σ 30.4 nights × occupancy × nightly rate per month).
              {seasonal.filledMonths.length > 0 &&
                ` ${seasonal.filledMonths.map((m) => MONTHS[m - 1]).join(", ")} had no data and use the average of the other months.`}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Revenue uses one nightly rate and occupancy all year. Real SA income is seasonal, so expect quieter winter months.
          </p>
        )}

        {range ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">From {range.n} nearby listings</th>
                  <th className="py-1.5 pr-3 font-medium">Revenue / mo</th>
                  <th className="py-1.5 font-medium">Cash flow / mo</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Low (p25)", range.low],
                    ["Base (median)", range.base],
                    ["High (p75)", range.high],
                  ] as const
                ).map(([label, l]) => (
                  <tr key={label} className="border-b border-border/30 last:border-0">
                    <td className="py-1.5 pr-3 text-muted-foreground">{label}</td>
                    <td className="py-1.5 pr-3 font-medium tabular-nums">{gbp(l.monthlyRevenue)}</td>
                    <td className={`py-1.5 font-medium tabular-nums ${l.monthlyCashFlow >= 0 ? "text-success" : "text-destructive"}`}>
                      {gbp(l.monthlyCashFlow)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-muted-foreground">
              Your figures: {gbp(results.monthlyIncome)}/mo revenue, {gbp(results.monthlyCashFlow)}/mo cash flow. The range keeps your costs and applies
              each listing&apos;s occupancy × nightly rate × 365.
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Not enough comparable listings (3+) for a low / base / high range.</p>
        )}

        <p className="text-xs text-muted-foreground">
          Platform fee: {platformPct}% of revenue ({gbp((platformPct / 100) * results.monthlyIncome)}/mo). Fees depend on the
          platform and its fee model, so check your own terms.
        </p>
        <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Rules: a mandatory national registration scheme for short-term lets in England is expected to start in March 2027, and
          your local planning authority decides whether you need planning permission. Scotland, Wales and Northern Ireland have their own
          rules, so check with the council.{" "}
          <a href={SA_RULES_SOURCE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
            gov.uk
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </CardContent>
    </Card>
  )
}
