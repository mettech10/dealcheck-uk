"use client"

/**
 * Compare strategies (P3-13): the same property as BTL, HMO, BRRRR and
 * serviced accommodation, side by side. Each column is a full engine run
 * (lib/strategyComparison.ts); inputs filled in for a strategy rather
 * than entered are listed under its column so differences are visible.
 * Runs only when opened.
 */
import { useMemo, useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatCurrency } from "@/lib/calculations"
import type { ScoreResult } from "@/lib/dealScoring"
import { compareStrategies, formatAssumed } from "@/lib/strategyComparison"
import type { BackendResults, CalculationResults, PropertyFormData } from "@/lib/types"

interface Props {
  data: PropertyFormData
  results: CalculationResults
  score: ScoreResult
  backendData?: BackendResults | null
}

export function StrategyComparison({ data, results, score, backendData }: Props) {
  const [open, setOpen] = useState(false)
  const columns = useMemo(
    () => (open ? compareStrategies(data, backendData, { results, score }) : []),
    [open, data, backendData, results, score],
  )

  return (
    <Card className="print:hidden">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Compare strategies</CardTitle>
        <p className="text-xs text-muted-foreground">
          This property run as each strategy with the full engine. Inputs that were filled in rather than entered are listed under each column.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Button variant="outline" size="sm" className="w-fit gap-2" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Hide comparison" : "Compare BTL, HMO, BRRRR and SA"}
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </Button>

        {open && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Metric</th>
                  {columns.map((c) => (
                    <th key={c.strategy} className="py-2 pr-3 text-right font-medium">
                      {c.name}
                      {c.isCurrent && <span className="ml-1 rounded bg-primary/10 px-1 text-[10px] text-primary">current</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr className="border-b border-border/30">
                  <td className="py-2 pr-3 text-muted-foreground">Deal score</td>
                  {columns.map((c) => (
                    <td key={c.strategy} className="py-2 pr-3 text-right font-semibold">
                      {c.score.total}/100
                      <div className="text-[10px] font-normal text-muted-foreground">{c.score.label}</div>
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-border/30">
                  <td className="py-2 pr-3 text-muted-foreground">Cash-on-cash ROI</td>
                  {columns.map((c) => (
                    <td key={c.strategy} className="py-2 pr-3 text-right">{c.roi.toFixed(1)}%</td>
                  ))}
                </tr>
                <tr className="border-b border-border/30">
                  <td className="py-2 pr-3 text-muted-foreground">Monthly cash flow</td>
                  {columns.map((c) => (
                    <td key={c.strategy} className={`py-2 pr-3 text-right ${c.monthlyCashFlow < 0 ? "text-red-600 dark:text-red-400" : ""}`}>
                      {formatCurrency(c.monthlyCashFlow)}
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-border/30">
                  <td className="py-2 pr-3 text-muted-foreground">
                    Capital required
                    <div className="text-[10px]">BRRRR: left in after refinance</div>
                  </td>
                  {columns.map((c) => (
                    <td key={c.strategy} className="py-2 pr-3 text-right">{formatCurrency(c.capitalRequired)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 align-top text-muted-foreground">Assumed for this column</td>
                  {columns.map((c) => (
                    <td key={c.strategy} className="py-2 pr-3 text-right align-top text-[11px] text-amber-700 dark:text-amber-400">
                      {c.isCurrent ? (
                        <span className="text-muted-foreground">Your inputs</span>
                      ) : c.assumed.length === 0 ? (
                        <span className="text-muted-foreground">Nothing assumed</span>
                      ) : (
                        <ul className="flex flex-col gap-0.5">
                          {c.assumed.map((a) => (
                            <li key={String(a.key)}>
                              {a.label}: {formatAssumed(a)} <span className="text-muted-foreground">({a.note})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Switch strategy above to edit an assumed input and run the full analysis for that strategy.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
