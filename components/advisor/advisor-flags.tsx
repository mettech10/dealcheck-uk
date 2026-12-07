import { orderAdvisorFlags } from "@/lib/advisor/parse"
import type { AdvisorFlag, AdvisorSeverity, AdvisorVerdict } from "@/lib/advisor/types"
import { cn } from "@/lib/utils"

const SEVERITY_TONE: Record<AdvisorSeverity, { row: string; badge: string; label: string }> = {
  stop: {
    row: "border-destructive/40 bg-destructive/5",
    badge: "border-destructive/30 bg-destructive/15 text-destructive",
    label: "Stop",
  },
  caution: {
    row: "border-warning/40 bg-warning/5",
    badge: "border-warning/30 bg-warning/15 text-warning",
    label: "Caution",
  },
  info: {
    row: "border-border bg-muted/40",
    badge: "border-border bg-muted text-muted-foreground",
    label: "Info",
  },
}

const VERDICT_TONE: Record<AdvisorVerdict, { badge: string; label: string }> = {
  go: {
    badge: "border-success/40 bg-success/15 text-success",
    label: "Go",
  },
  caution: {
    badge: "border-warning/40 bg-warning/15 text-warning",
    label: "Caution",
  },
  stop: {
    badge: "border-destructive/40 bg-destructive/15 text-destructive",
    label: "Stop",
  },
}

export function AdvisorVerdictBadge({ verdict }: { verdict: AdvisorVerdict }) {
  const tone = VERDICT_TONE[verdict]
  return (
    <span
      data-advisor-verdict={verdict}
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
        tone.badge,
      )}
    >
      {tone.label}
    </span>
  )
}

export function AdvisorFlagList({ flags }: { flags: AdvisorFlag[] }) {
  const ordered = orderAdvisorFlags(flags)
  if (ordered.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {ordered.map((flag, index) => {
        const tone = SEVERITY_TONE[flag.severity]
        return (
          <div
            key={`${flag.severity}-${flag.title}-${index}`}
            data-advisor-flag={flag.severity}
            className={cn("rounded-lg border p-3", tone.row)}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">{flag.title}</p>
              <span
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                  tone.badge,
                )}
              >
                {tone.label}
              </span>
            </div>
            {flag.detail ? (
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{flag.detail}</p>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
