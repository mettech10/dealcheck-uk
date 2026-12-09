/**
 * Portfolio card review line (P3-10): mortgage fix status and where the
 * current value came from (user, or UK HPI index-linked).
 */

import { CalendarClock, LineChart } from "lucide-react"
import { fixStatusLabel } from "@/lib/portfolio/reminders"
import { UKHPI_SOURCE } from "@/lib/portfolio/hpi"

export interface ReviewFields {
  mortgage_fix_end_date?: string | null
  auto_value_update?: boolean | null
  value_source?: string | null
  hpi_last_month?: string | null
  hpi_base_month?: string | null
}

const TONE = {
  info: "border-border/60 text-muted-foreground",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  danger: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400",
} as const

const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })

export function ReviewBadges({ p, today = new Date() }: { p: ReviewFields; today?: Date }) {
  const fix = fixStatusLabel(p.mortgage_fix_end_date, today)
  const hpi = p.auto_value_update
    ? p.value_source === "hpi" && p.hpi_last_month
      ? `Value index-linked to UK HPI (${monthLabel(p.hpi_last_month)})`
      : "UK HPI updates on: first update after the next monthly index"
    : null
  if (!fix && !hpi) return null
  return (
    <div className="flex flex-wrap gap-2 text-[11px]" data-testid="review-badges">
      {fix && (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${TONE[fix.tone]}`}>
          <CalendarClock className="size-3" /> {fix.text}
        </span>
      )}
      {hpi && (
        <a
          href={UKHPI_SOURCE.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-muted-foreground hover:text-foreground"
        >
          <LineChart className="size-3" /> {hpi}
        </a>
      )}
    </div>
  )
}
