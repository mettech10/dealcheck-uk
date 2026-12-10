/**
 * Request helpers shared by the discovery routes for saved-search alerts.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

/** Parse optional alert thresholds from a request body. Blank → null. */
export function parseAlertThresholds(
  body: Record<string, unknown>,
): { minGrossYield: number | null; minScore: number | null } | { error: string } {
  const read = (v: unknown): number | null | "bad" => {
    if (v === undefined || v === null || v === "") return null
    const n = Number(v)
    return Number.isFinite(n) ? n : "bad"
  }
  const y = read(body.alertMinGrossYield)
  const s = read(body.alertMinScore)
  if (y === "bad" || (y !== null && (y < 0 || y > 50))) return { error: "Minimum gross yield must be between 0 and 50%" }
  if (s === "bad" || (s !== null && (s < 0 || s > 100))) return { error: "Minimum score must be between 0 and 100" }
  return { minGrossYield: y, minScore: s === null ? null : Math.round(s) }
}

/** Saved searches of this user that can currently send alerts. */
export async function countActiveAlerts(admin: SupabaseClient, userId: string, excludeSearchId?: string): Promise<number> {
  let q = admin
    .from("discovery_searches")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_recurring", true)
    .eq("status", "active")
    .eq("alert_enabled", true)
    .is("alert_unsubscribed_at", null)
  if (excludeSearchId) q = q.neq("id", excludeSearchId)
  const { count } = await q
  return count ?? 0
}
