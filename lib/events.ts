/**
 * Minimal platform event sink (P3-09 seeds it with `search.matched`).
 *
 * Producers depend on the EventSink interface, not on storage, so a module
 * stays self-contained and tests pass a recording sink. The default sink
 * appends to the `platform_events` table; a webhook/MCP fan-out can read
 * from there later without producers changing.
 *
 * Emitting never throws: a failed write is logged and the caller carries on.
 */

import { createAdminClient } from "@/lib/supabase/admin"

export interface SearchMatchedPayload {
  searchId: string
  userId: string
  /** Listings in this alert email (dedupe keys: canonical property id or URL). */
  listingKeys: string[]
  matchCount: number
}

export interface PlatformEventMap {
  "search.matched": SearchMatchedPayload
}

export type PlatformEventName = keyof PlatformEventMap

export interface EventSink {
  emit<N extends PlatformEventName>(name: N, payload: PlatformEventMap[N]): Promise<void>
}

/** Appends to platform_events (service role). */
export const supabaseEventSink: EventSink = {
  async emit(name, payload) {
    try {
      const userId = (payload as { userId?: string }).userId ?? null
      const { error } = await createAdminClient()
        .from("platform_events")
        .insert({ name, user_id: userId, payload })
      if (error) console.warn(`[events] ${name} write failed:`, error.message)
    } catch (err) {
      console.warn(`[events] ${name} write threw:`, err)
    }
  },
}
