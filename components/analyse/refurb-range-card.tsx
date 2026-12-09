"use client"

import { useMemo, useState } from "react"
import { ExternalLink, Hammer } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { calculateAll } from "@/lib/calculations"
import { EPC_SOURCES } from "@/lib/refurbRange"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

const gbp = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`
const SCOPE_LABEL = { cosmetic: "cosmetic", medium: "medium", heavy: "heavy" } as const

/**
 * Refurb range (P3-07): base with low–high, a "High case" toggle that
 * re-runs the deal at the high refurb figure, contingency as its own line,
 * and the EPC upgrade line with gov.uk-sourced wording.
 */
export function RefurbRangeCard({ data, results }: { data: PropertyFormData; results: CalculationResults }) {
  const [highCase, setHighCase] = useState(false)
  const est = results.refurbEstimate
  const high = useMemo(
    () => (est && est.base > 0 ? calculateAll({ ...data, refurbishmentBudget: est.high }) : null),
    [data, est],
  )
  if (!est || (est.base <= 0 && !est.epcUpgrade)) return null
  const shown = highCase && high ? high : results
  const epc = est.epcUpgrade

  return (
    <Card data-testid="refurb-range">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Hammer className="size-4 text-muted-foreground" aria-hidden />
          Refurbishment
          {est.base > 0 && (
            <span className="ml-auto flex rounded-lg border border-border/50 bg-muted/30 p-0.5" role="group" aria-label="Refurb case">
              {(
                [
                  [false, "Base"],
                  [true, "High case"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={highCase === v}
                  onClick={() => setHighCase(v)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    highCase === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {est.base > 0 && (
          <>
            <Row label="Refurb budget" value={gbp(highCase ? est.high : est.base)} sub={`range ${gbp(est.low)}–${gbp(est.high)}`} />
            <Row
              label={`Contingency (${est.contingencyPct}%, ${SCOPE_LABEL[est.scope]} works)`}
              value={gbp(highCase ? Math.round((est.high * est.contingencyPct) / 100) : est.contingency)}
              sub="hold back for overruns"
            />
          </>
        )}
        {epc && (
          <Row
            label={`EPC upgrade (band ${epc.band} → ${epc.belowE ? "E now, C by 2030" : "C by 2030"})`}
            value={epc.cost > 0 ? gbp(epc.cost) : "Add a quote"}
            sub={epc.basis === "e_cost_cap" ? "£3,500 cap, editable" : epc.basis === "user" ? "your figure" : "not costed"}
          />
        )}
        {est.base > 0 && (
          <div className="mt-1 grid grid-cols-2 gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs">
            <span className="text-muted-foreground">Capital required</span>
            <span className="text-right font-medium tabular-nums">{gbp(shown.totalCapitalRequired)}</span>
            <span className="text-muted-foreground">Cash-on-cash return</span>
            <span className="text-right font-medium tabular-nums">{shown.cashOnCashReturn.toFixed(2)}%</span>
          </div>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          Range is the budget × 0.85 to × 1.25. {epc ? "The EPC cost is included in capital required. " : ""}
          Rented homes in England and Wales must be EPC E or better now: landlords don&apos;t have to spend more than £3,500
          to reach it.{" "}
          <a href={EPC_SOURCES.current} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
            gov.uk <ExternalLink className="size-3" aria-hidden />
          </a>{" "}
          The government plans a move to EPC C from 1 October 2030.{" "}
          <a href={EPC_SOURCES.planned} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
            gov.uk <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </CardContent>
    </Card>
  )
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/30 py-1.5 last:border-0">
      <span className="text-muted-foreground">
        {label}
        {sub && <span className="block text-[11px]">{sub}</span>}
      </span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  )
}
