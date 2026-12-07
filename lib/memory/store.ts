/**
 * Service-role access to public.memory_items.
 * Never throws: a missing table or a rejected write is logged and ignored
 * so agents and the intelligence pipeline keep their existing tables working.
 */

import { createAdminClient } from "@/lib/supabase/admin"
import { METHODOLOGY_VERSION } from "@/lib/engine/messages"
import type { MemoryItem, MemoryQuery, MemoryWrite } from "./types"

export type { MemoryItem, MemoryQuery, MemoryWrite } from "./types"

type MemoryRead = { data: unknown; error: { message: string } | null }

interface MemoryFilter extends PromiseLike<MemoryRead> {
  select: (columns: string) => MemoryFilter
  eq: (column: string, value: string) => MemoryFilter
  upsert: (rows: unknown, options?: { onConflict?: string }) => Promise<{ error: { message: string } | null }>
}

export interface MemoryClient {
  from: (table: string) => MemoryFilter
}

let memoryClientFactory: () => MemoryClient = () => createAdminClient() as unknown as MemoryClient

/** Test seam. Production code leaves the service-role client in place. */
export function setMemoryClientForTests(factory?: () => MemoryClient): void {
  memoryClientFactory = factory ?? (() => createAdminClient() as unknown as MemoryClient)
}

function clientOr(client?: MemoryClient): MemoryClient {
  return client ?? memoryClientFactory()
}

export async function upsertMemory(items: MemoryWrite[], client?: MemoryClient): Promise<void> {
  if (items.length === 0) return
  try {
    const admin = clientOr(client)
    const now = new Date().toISOString()
    const rows = items.map((item) => ({
      scope: item.scope,
      subject_id: item.subject_id,
      user_id: item.user_id ?? null,
      kind: item.kind,
      key: item.key,
      content: item.content ?? {},
      summary: item.summary ?? null,
      source: item.source,
      confidence: item.confidence ?? null,
      methodology_version: item.methodology_version ?? METHODOLOGY_VERSION,
      updated_at: now,
      expires_at: item.expires_at ?? null,
    }))
    const { error } = await admin.from("memory_items").upsert(rows, {
      onConflict: "scope,subject_id,kind,key",
    })
    if (error) console.warn("[memory] upsert failed:", error.message)
  } catch (err) {
    console.warn("[memory] upsert failed:", err instanceof Error ? err.message : err)
  }
}

export async function getMemory(query: MemoryQuery, client?: MemoryClient): Promise<MemoryItem[]> {
  try {
    const admin = clientOr(client)
    let filter = admin.from("memory_items").select("*").eq("scope", query.scope).eq("subject_id", query.subjectId)
    if (query.kind) filter = filter.eq("kind", query.kind)
    if (query.userId) filter = filter.eq("user_id", query.userId)
    const { data, error } = await filter
    if (error) {
      console.warn("[memory] read failed:", error.message)
      return []
    }
    return (Array.isArray(data) ? data : []) as MemoryItem[]
  } catch (err) {
    console.warn("[memory] read failed:", err instanceof Error ? err.message : err)
    return []
  }
}
