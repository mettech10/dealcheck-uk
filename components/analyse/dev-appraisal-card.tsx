"use client"

/**
 * Development appraisal summary (P3-08).
 *
 * Residual-style statement: GDV → costs (with CIL and s106 as their own
 * lines) → profit on cost and on GDV → residual land value. Shows the
 * drawdown utilisation behind the interest figure, and a 3×3 GDV ×
 * build-cost sensitivity grid where every cell is a full recalculation
 * (DevelopmentResult.sensitivityGrid).
 */

import { Calculator } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { DevelopmentResult } from "@/lib/developmentCalculations"
import { formatCurrency } from "@/lib/calculations"

const PROFILE_LABEL: Record<DevelopmentResult["financeDrawdownProfile"], string> = {
  "s-curve": "S-curve",
  linear: "Linear",
  "front-loaded": "Front-loaded",
  "back-loaded": "Back-loaded",
  custom: "Your figure",
}

const signed = (n: number) => (n > 0 ? `+${n}%` : n < 0 ? `${n}%` : "Base")

function Line({ label, value, strong, minus }: { label: string; value: number; strong?: boolean; minus?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-1 text-sm ${strong ? "border-t border-border/60 pt-2 font-semibold" : ""}`}>
      <span className={strong ? "text-foreground" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums text-foreground">
        {minus && value > 0 ? "−" : ""}
        {formatCurrency(Math.abs(value))}
        {!minus && value < 0 ? " (loss)" : ""}
      </span>
    </div>
  )
}

export function DevAppraisalCard({ dev }: { dev: DevelopmentResult }) {
  const otherPlanning = dev.planningObligationsTotal - dev.cilTotal - dev.s106Total
  const grid = dev.sensitivityGrid ?? []
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Calculator className="size-5 text-primary" /> Appraisal Summary
        </CardTitle>
        <CardDescription>
          Profit on cost and on GDV, residual land value, and how they move with GDV and build cost.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div>
          <Line label="Gross development value" value={dev.totalGDV} />
          {dev.affordableHousingDiscount > 0 && (
            <Line label="Affordable housing discount" value={dev.affordableHousingDiscount} minus />
          )}
          <Line label="Acquisition (incl. SDLT, legal, survey)" value={dev.acquisitionTotal} minus />
          <Line label="Construction (incl. contingency)" value={dev.constructionTotal} minus />
          <Line label="Professional fees" value={dev.professionalFeesTotal} minus />
          <Line label="CIL" value={dev.cilTotal} minus />
          <Line label="Section 106" value={dev.s106Total} minus />
          {otherPlanning > 0 && <Line label="Planning and building regs fees" value={otherPlanning} minus />}
          <Line label="Finance" value={dev.financeCostTotal} minus />
          <Line label="Sales and marketing" value={dev.exitCostsTotal} minus />
          <Line label="Profit" value={dev.grossProfit} strong />
          <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-md border border-border/60 p-2">
              <div className="text-muted-foreground">Profit on cost</div>
              <div className="text-base font-semibold text-foreground">{dev.profitOnCost.toFixed(1)}%</div>
            </div>
            <div className="rounded-md border border-border/60 p-2">
              <div className="text-muted-foreground">Profit on GDV</div>
              <div className="text-base font-semibold text-foreground">{dev.profitOnGDV.toFixed(1)}%</div>
            </div>
            <div className="rounded-md border border-border/60 p-2">
              <div className="text-muted-foreground">Residual land value ({dev.rlvProfitTargetPercent}% on cost)</div>
              <div className="text-base font-semibold text-foreground">{formatCurrency(dev.residualLandValue)}</div>
            </div>
          </div>
        </div>

        <p className="rounded-md bg-muted/40 p-2 text-xs text-muted-foreground" data-testid="drawdown-line">
          Interest assumes {PROFILE_LABEL[dev.financeDrawdownProfile]} drawdown: on average{" "}
          <strong className="text-foreground">{dev.financeUtilisationPercent}%</strong> of the construction tranche is
          outstanding over the {dev.financeTermMonths}-month term ({formatCurrency(dev.financeConstructionInterest)}), plus
          the day-1 land advance for the full term ({formatCurrency(dev.financeDay1Interest)}). Change the profile or enter
          your lender&apos;s figure in the finance inputs.
        </p>

        {grid.length > 0 && (
          <div>
            <div className="mb-2 text-sm font-semibold text-foreground">Sensitivity: profit on cost (profit)</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs" data-testid="dev-sensitivity-grid">
                <thead>
                  <tr>
                    <th className="p-1 text-left font-medium text-muted-foreground">Build cost ↓ / GDV →</th>
                    {grid[0].map((c) => (
                      <th key={c.gdvDeltaPct} className="p-1 text-right font-medium text-muted-foreground">
                        {signed(c.gdvDeltaPct)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grid.map((row) => (
                    <tr key={row[0].buildDeltaPct} className="border-t border-border/40">
                      <th className="p-1 text-left font-medium text-muted-foreground">{signed(row[0].buildDeltaPct)}</th>
                      {row.map((c) => {
                        const base = c.gdvDeltaPct === 0 && c.buildDeltaPct === 0
                        const tone = c.profitOnCost < 15 ? "text-red-500" : c.profitOnCost < 20 ? "text-amber-500" : "text-emerald-500"
                        return (
                          <td key={c.gdvDeltaPct} className={`p-1 text-right tabular-nums ${base ? "font-semibold" : ""}`}>
                            <span className={tone}>{c.profitOnCost.toFixed(1)}%</span>
                            <span className="block text-[10px] text-muted-foreground">{formatCurrency(c.grossProfit)}</span>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Build cost moves £/m² and abnormals together, so construction (incl. contingency) moves by the same %.
              Each cell is a full recalculation, so fees, finance and sales costs follow. Red is below 15% on cost, amber below 20%.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
