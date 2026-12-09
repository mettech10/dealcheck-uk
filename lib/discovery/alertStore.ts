/**
 * Supabase implementation of AlertStore (P3-09). Service-role only; the
 * alert tables have RLS on with no client policies.
 */

import type { SupabaseClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import { checkCanAnalyse } from "@/lib/usageGate"
import { listingKey, type AlertStore, type DiscoveryResultRow, type SavedSearchAlert } from "./alerts"

const RESULT_COLUMNS =
  "listing_url, property_id, address, postcode, price, bedrooms, passed_tier1, dismissed_by_user, status, best_strategy, best_score, tier1_signals, full_analysis"

type SearchRow = {
  id: string
  user_id: string | null
  search_name: string | null
  created_at: string
  alert_enabled: boolean | null
  alert_min_gross_yield: number | null
  alert_min_score: number | null
  alert_unsubscribed_at: string | null
  alert_last_sent_at: string | null
  alert_baseline_at: string | null
}

export function toSavedSearchAlert(r: SearchRow): SavedSearchAlert | null {
  if (!r.user_id) return null
  return {
    searchId: r.id,
    userId: r.user_id,
    searchName: r.search_name,
    createdAt: r.created_at,
    criteria: { minGrossYield: r.alert_min_gross_yield, minScore: r.alert_min_score },
    alertsEnabled: r.alert_enabled !== false,
    unsubscribedAt: r.alert_unsubscribed_at,
    lastSentAt: r.alert_last_sent_at,
    baselineAt: r.alert_baseline_at,
  }
}

export function supabaseAlertStore(client?: SupabaseClient): AlertStore {
  const db = () => client ?? createAdminClient()
  return {
    async listAlerts() {
      const { data, error } = await db()
        .from("discovery_searches")
        .select(
          "id, user_id, search_name, created_at, alert_enabled, alert_min_gross_yield, alert_min_score, alert_unsubscribed_at, alert_last_sent_at, alert_baseline_at",
        )
        .eq("is_recurring", true)
        .eq("status", "active")
      if (error) throw new Error(`listAlerts: ${error.message}`)
      return ((data ?? []) as unknown as SearchRow[])
        .map(toSavedSearchAlert)
        .filter((a): a is SavedSearchAlert => a !== null)
    },
    async getResults(searchId) {
      const { data, error } = await db()
        .from("discovery_results")
        .select(RESULT_COLUMNS)
        .eq("search_id", searchId)
        .eq("dismissed_by_user", false)
        .eq("passed_tier1", true)
        .limit(500)
      if (error) throw new Error(`getResults: ${error.message}`)
      return (data ?? []) as unknown as DiscoveryResultRow[]
    },
    async getHandledKeys(searchId) {
      const { data, error } = await db()
        .from("discovery_alert_sent")
        .select("listing_key")
        .eq("search_id", searchId)
      if (error) throw new Error(`getHandledKeys: ${error.message}`)
      return new Set(((data ?? []) as Array<{ listing_key: string }>).map((r) => r.listing_key))
    },
    async recordHandled(searchId, keys, kind, at) {
      if (!keys.length) return
      const { error } = await db()
        .from("discovery_alert_sent")
        .upsert(
          keys.map((k) => ({ search_id: searchId, listing_key: k, kind, sent_at: at })),
          { onConflict: "search_id,listing_key", ignoreDuplicates: true },
        )
      if (error) throw new Error(`recordHandled: ${error.message}`)
    },
    async markSent(searchId, at) {
      await db().from("discovery_searches").update({ alert_last_sent_at: at }).eq("id", searchId)
    },
    async markBaselined(searchId, at) {
      await db().from("discovery_searches").update({ alert_baseline_at: at }).eq("id", searchId)
    },
    async getUserEmail(userId) {
      const { data } = await db().auth.admin.getUserById(userId)
      return data?.user?.email ?? null
    },
    async getUserTier(userId) {
      return (await checkCanAnalyse(userId)).tier ?? "free"
    },
  }
}

/**
 * Mark everything a search currently shows as seen, so the first alert
 * email only carries listings found after the user saved it.
 */
export async function baselineSavedSearch(searchId: string, client?: SupabaseClient): Promise<void> {
  const store = supabaseAlertStore(client)
  const rows = await store.getResults(searchId)
  const at = new Date().toISOString()
  await store.recordHandled(searchId, rows.map(listingKey), "baseline", at)
  await store.markBaselined(searchId, at)
}
