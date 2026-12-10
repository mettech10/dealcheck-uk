/**
 * PATCH /api/discovery/alerts — turn a saved search's alert on/off or change
 * its thresholds. Body: { searchId, enabled?, alertMinGrossYield?, alertMinScore? }.
 *
 * Turning an alert back on checks the tier limit, clears any unsubscribe
 * and re-baselines, so the next email only carries listings found from now.
 */

import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/apiAuth"
import { createAdminClient } from "@/lib/supabase/admin"
import { checkCanAnalyse } from "@/lib/usageGate"
import { savedSearchAlertLimit } from "@/lib/tiers"
import { baselineSavedSearch } from "@/lib/discovery/alertStore"
import { countActiveAlerts, parseAlertThresholds } from "@/lib/discovery/alertRoutes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function PATCH(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  const searchId = String(body.searchId ?? "")
  if (!searchId) return NextResponse.json({ error: "searchId is required" }, { status: 400 })

  const admin = createAdminClient()
  const { data: search } = await admin
    .from("discovery_searches")
    .select("id, user_id, is_recurring, alert_enabled, alert_unsubscribed_at")
    .eq("id", searchId)
    .maybeSingle()
  const row = search as unknown as
    | { id: string; user_id: string; is_recurring: boolean | null; alert_enabled: boolean | null; alert_unsubscribed_at: string | null }
    | null
  if (!row) return NextResponse.json({ error: "Search not found" }, { status: 404 })
  if (row.user_id !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!row.is_recurring) {
    return NextResponse.json({ error: "Only searches that run automatically can send alerts" }, { status: 400 })
  }

  const update: Record<string, unknown> = {}
  if ("alertMinGrossYield" in body || "alertMinScore" in body) {
    const t = parseAlertThresholds(body)
    if ("error" in t) return NextResponse.json({ error: t.error }, { status: 400 })
    if ("alertMinGrossYield" in body) update.alert_min_gross_yield = t.minGrossYield
    if ("alertMinScore" in body) update.alert_min_score = t.minScore
  }

  const wasLive = row.alert_enabled !== false && !row.alert_unsubscribed_at
  let rebaseline = false
  if (body.enabled === true && !wasLive) {
    const tier = (await checkCanAnalyse(user.id)).tier
    const limit = savedSearchAlertLimit(tier)
    if ((await countActiveAlerts(admin, user.id, searchId)) >= limit) {
      return NextResponse.json(
        { error: `Your plan includes ${limit} saved search alert${limit === 1 ? "" : "s"}.`, code: "alert_limit", limit },
        { status: 403 },
      )
    }
    update.alert_enabled = true
    update.alert_unsubscribed_at = null
    rebaseline = true
  } else if (body.enabled === false) {
    update.alert_enabled = false
  }

  if (Object.keys(update).length) {
    const { error } = await admin.from("discovery_searches").update(update).eq("id", searchId)
    if (error) return NextResponse.json({ error: "Could not update alert" }, { status: 500 })
  }
  if (rebaseline) await baselineSavedSearch(searchId, admin).catch(() => undefined)
  return NextResponse.json({ ok: true })
}
