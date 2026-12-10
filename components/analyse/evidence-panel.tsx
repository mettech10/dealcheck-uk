"use client"

import { ChevronDown, ExternalLink, FileSearch } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { dataConfidence, SOURCE_LABEL, type Evidence } from "@/lib/evidence"

function formatValue(e: Evidence): string {
  if (e.value == null) return "Not available"
  if (typeof e.value === "string") return e.value
  const money = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`
  switch (e.unit) {
    case "gbp":
      return money(e.value)
    case "gbp_pcm":
      return `${money(e.value)}/mo`
    case "gbp_night":
      return `${money(e.value)}/night`
    case "pct":
      return `${e.value}%`
    default:
      return String(e.value)
  }
}

function formatRange(e: Evidence): string | null {
  if (!e.range) return null
  const money = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`
  return `${money(e.range.low)}–${money(e.range.high)}`
}

const LEVEL_CLASS = {
  high: "bg-emerald-500",
  medium: "bg-amber-500",
  low: "bg-red-500",
} as const

/**
 * Evidence panel (P3-01): where each key input came from, with dates,
 * sample sizes and ranges, plus a data-confidence meter (share of rows
 * that aren't assumptions). Collapsed by default; the score is unchanged.
 */
export function EvidencePanel({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return null
  const c = dataConfidence(evidence)
  return (
    <Card data-testid="evidence-panel" className="py-0">
      <CardContent className="p-0">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
            <FileSearch className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="text-base font-semibold text-foreground">Evidence</span>
            <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <span className="hidden sm:inline">Data confidence</span>
              <span
                className="relative h-1.5 w-16 overflow-hidden rounded-full bg-muted"
                role="meter"
                aria-label="Data confidence"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={c.pct}
              >
                <span className={`absolute inset-y-0 left-0 ${LEVEL_CLASS[c.level]}`} style={{ width: `${c.pct}%` }} />
              </span>
              <span className="font-medium text-foreground tabular-nums">{c.pct}%</span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="border-t border-border/50 px-5 pb-4 pt-2">
            <p className="mb-2 text-xs text-muted-foreground">
              {c.backed} of {c.total} inputs are backed by your own figures, market data or official rates. Inputs marked{" "}
              <span className="font-medium text-amber-700 dark:text-amber-400">Assumption</span> have no evidence behind them yet.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Input</th>
                    <th className="py-2 pr-3 font-medium">Value</th>
                    <th className="py-2 pr-3 font-medium">Source</th>
                    <th className="py-2 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.map((e) => {
                    const range = formatRange(e)
                    const detail = [
                      e.sampleSize ? `n=${e.sampleSize}` : null,
                      range ? `range ${range}` : null,
                      e.asOf ? `as of ${e.asOf}` : null,
                    ].filter(Boolean)
                    return (
                      <tr key={e.field} data-source={e.source} className="border-b border-border/30 align-top last:border-0">
                        <td className="py-2 pr-3 text-foreground">{e.label}</td>
                        <td className="py-2 pr-3 font-medium tabular-nums text-foreground">{formatValue(e)}</td>
                        <td className="py-2 pr-3">
                          {e.source === "assumption" ? (
                            <span className="inline-flex rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                              Assumption
                            </span>
                          ) : (
                            <span className="text-xs text-foreground">
                              {e.url ? (
                                <a href={e.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                                  {SOURCE_LABEL[e.source]}
                                  <ExternalLink className="size-3" aria-hidden />
                                </a>
                              ) : (
                                SOURCE_LABEL[e.source]
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-xs text-muted-foreground">
                          {e.note}
                          {detail.length > 0 && <span className="block">{detail.join(" · ")}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  )
}
