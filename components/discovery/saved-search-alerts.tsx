"use client"

/**
 * Saved searches with email alerts (P3-09): lists the user's recurring
 * searches, their thresholds and alert state, with an on/off switch.
 */

import { useState } from "react"
import { Bell, BellOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { describeCriteria } from "@/lib/discovery/alertCriteria"

export interface SavedSearchRow {
  id: string
  search_name: string | null
  postcode_areas: string[] | null
  frequency: string | null
  is_recurring: boolean | null
  alert_enabled?: boolean | null
  alert_min_gross_yield?: number | null
  alert_min_score?: number | null
  alert_unsubscribed_at?: string | null
  alert_last_sent_at?: string | null
}

export function alertIsLive(s: SavedSearchRow): boolean {
  return s.alert_enabled !== false && !s.alert_unsubscribed_at
}

export function SavedSearchAlerts({
  searches,
  limit,
  onChanged,
}: {
  searches: SavedSearchRow[]
  limit: number
  onChanged?: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const saved = searches.filter((s) => s.is_recurring)
  if (!saved.length) return null
  const live = saved.filter(alertIsLive).length

  const toggle = async (s: SavedSearchRow) => {
    setBusy(s.id)
    setError(null)
    try {
      const res = await fetch("/api/discovery/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ searchId: s.id, enabled: !alertIsLive(s) }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) setError(d.error ?? "Could not update the alert")
      else onChanged?.()
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="mt-8 rounded-xl border border-border/60 bg-card p-5" data-testid="saved-search-alerts">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Saved searches</h2>
        <span className="text-xs text-muted-foreground">
          {live}/{limit} email alerts on
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border/50">
        {saved.map((s) => {
          const on = alertIsLive(s)
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-foreground">
                  {s.search_name || (s.postcode_areas ?? []).join(", ")}
                </div>
                <div className="text-xs text-muted-foreground">
                  Runs {s.frequency === "daily" ? "daily" : "weekly"} ·{" "}
                  {on
                    ? `Emails new listings with ${describeCriteria({ minGrossYield: s.alert_min_gross_yield, minScore: s.alert_min_score })}`
                    : s.alert_unsubscribed_at
                      ? "Unsubscribed from email"
                      : "Email alerts off"}
                </div>
              </div>
              <Button size="sm" variant={on ? "outline" : "default"} disabled={busy === s.id} onClick={() => toggle(s)}>
                {on ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
                {on ? "Turn off alerts" : "Turn on alerts"}
              </Button>
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </section>
  )
}
