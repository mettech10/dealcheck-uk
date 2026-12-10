/**
 * Live chat with the Metusa team: server-only. The user's side is written
 * with the service role after checking who is asking: a signed-in user, or a
 * visitor holding the random key in the `mz_support` cookie (only its hash
 * is stored). The team replies from Metusa Studio.
 */

import { createHash, randomBytes } from "node:crypto"
import { cookies, headers } from "next/headers"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { VISITOR_COOKIE, VISITOR_KEY_RE, type ChatMessage, type ChatThread } from "./rules"

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")

export type Who =
  | { kind: "user"; userId: string; email: string | null; name: string | null }
  | { kind: "visitor"; keyHash: string | null }

export async function whoIsAsking(): Promise<Who> {
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    const u = data.user
    if (u) {
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>
      const name =
        (typeof meta.full_name === "string" && meta.full_name) || (typeof meta.name === "string" && meta.name) || null
      return { kind: "user", userId: u.id, email: u.email ?? null, name }
    }
  } catch {
    // treat as a visitor
  }
  const key = (await cookies()).get(VISITOR_COOKIE)?.value ?? ""
  return { kind: "visitor", keyHash: VISITOR_KEY_RE.test(key) ? sha256(key) : null }
}

/** A new visitor key: set as an HttpOnly cookie, stored only as a hash. */
export async function issueVisitorKey(): Promise<string> {
  const key = randomBytes(32).toString("base64url")
  ;(await cookies()).set(VISITOR_COOKIE, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 180 * 86_400,
  })
  return sha256(key)
}

export async function ipHash(): Promise<string | null> {
  const h = await headers()
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "").split(",")[0].trim()
  return ip ? sha256(`${process.env.SUPPORT_CHAT_SALT || "metalyzi-support"}:${ip}`) : null
}

type ThreadRow = ChatThread & { user_last_read_at: string | null }

/** The person's most recent chat, if any. */
export async function latestThread(who: Who): Promise<ThreadRow | null> {
  const db = createAdminClient()
  let q = db
    .from("support_threads")
    .select("id, status, user_last_read_at")
    .order("last_message_at", { ascending: false })
    .limit(1)
  if (who.kind === "user") q = q.eq("user_id", who.userId)
  else if (who.keyHash) q = q.eq("visitor_key_hash", who.keyHash)
  else return null
  const { data, error } = await q.maybeSingle()
  if (error) throw new Error("thread_lookup")
  return (data as ThreadRow | null) ?? null
}

export async function threadMessages(threadId: string): Promise<ChatMessage[]> {
  const { data, error } = await createAdminClient()
    .from("support_messages")
    .select("id, sender, body, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(100)
  if (error) throw new Error("messages")
  return ((data ?? []) as ChatMessage[]).reverse()
}

export async function markRead(threadId: string) {
  await createAdminClient().from("support_threads").update({ user_last_read_at: new Date().toISOString() }).eq("id", threadId)
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
