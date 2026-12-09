"use client"

/**
 * Info popover for a results metric (P3-15). Content comes from
 * lib/metricDefinitions.ts, the same map the tests check against the
 * engine, so the formula shown is the formula used.
 */
import { Info } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { METRIC_DEFINITIONS, type MetricId } from "@/lib/metricDefinitions"

export function MetricInfo({ id }: { id: MetricId }) {
  const def = METRIC_DEFINITIONS[id]
  if (!def) return null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`What is ${def.label}?`}
          className="inline-flex size-4 items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
        >
          <Info className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 text-xs normal-case tracking-normal" align="start">
        <MetricDefinitionBody id={id} />
      </PopoverContent>
    </Popover>
  )
}

export function MetricDefinitionBody({ id }: { id: MetricId }) {
  const def = METRIC_DEFINITIONS[id]
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold text-foreground">{def.label}</p>
      <p className="text-foreground/85">{def.meaning}</p>
      <p>
        <span className="font-medium text-foreground">Formula: </span>
        <span className="text-muted-foreground">{def.formula}</span>
      </p>
      <p className="text-muted-foreground">{def.basis}</p>
    </div>
  )
}

/** Labelled row with an info popover — for the Returns blocks. */
export function MetricLabel({ id, children }: { id: MetricId; children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      {children ?? METRIC_DEFINITIONS[id].label}
      <MetricInfo id={id} />
    </span>
  )
}
