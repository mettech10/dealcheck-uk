"use client"

/**
 * Metrics glossary (P3-15): every metric shown for this strategy with its
 * meaning, formula and basis. Collapsed by default.
 */
import { useState } from "react"
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { glossaryFor } from "@/lib/stripMetrics"
import type { InvestmentType } from "@/lib/types"
import { MetricDefinitionBody } from "./metric-info"

export function MetricsGlossary({ strategy }: { strategy: InvestmentType }) {
  const [open, setOpen] = useState(false)
  const ids = glossaryFor(strategy)
  if (ids.length === 0) return null
  return (
    <Card>
      <CardHeader className="pb-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-center justify-between text-left"
        >
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="size-4 text-primary" />
            How these metrics are calculated
          </CardTitle>
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </CardHeader>
      {open && (
        <CardContent className="grid gap-4 text-xs sm:grid-cols-2">
          {ids.map((id) => (
            <div key={id} className="rounded-md border border-border/50 p-3">
              <MetricDefinitionBody id={id} />
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  )
}
