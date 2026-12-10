/**
 * POST /api/support/messages  { body, email?, name?, page?, company? }
 *
 * Adds the asker's message to their open chat with the Metusa team, starting
 * one if needed. Signed-out visitors give an email so the team can reply,
 * and get a cookie so the chat follows them on this browser. `company` is a
 * hidden field: anything in it means a bot, which is quietly ignored.
 */
import { createAdminClient } from "@/lib/supabase/admin"
import { ipHash, issueVisitorKey, json, latestThread, threadMessages, whoIsAsking } from "@/lib/support-chat/server"
import {
  MAX_NEW_CHATS_PER_DAY,
  MAX_NEW_VISITOR_CHATS_PER_HOUR,
  MAX_PER_TEN_MINUTES,
  cleanBody,
  cleanEmail,
  cleanName,
  cleanPage,
} from "@/lib/support-chat/rules"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const input = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!input) return json({ error: "bad_request" }, 400)
  if (typeof input.company === "string" && input.company.trim()) return json({ ok: true, thread: null, messages: [] })

  const body = cleanBody(input.body)
  if (!body) return json({ error: "bad_message" }, 400)
  const page = cleanPage(input.page)
  const who = await whoIsAsking()
  const db = createAdminClient()

  try {
    let thread: { id: string; status: string } | null = await latestThread(who)
    if (thread?.status !== "open") thread = null

    if (thread) {
      const since = new Date(Date.now() - 10 * 60_000).toISOString()
      const { count } = await db
        .from("support_messages")
        .select("id", { count: "exact", head: true })
        .eq("thread_id", thread.id)
        .eq("sender", "user")
        .gte("created_at", since)
      if ((count ?? 0) >= MAX_PER_TEN_MINUTES) return json({ error: "slow_down" }, 429)
    } else {
      // Starting a chat: who to reply to, and limits against floods.
      const email = who.kind === "user" ? who.email : cleanEmail(input.email)
      if (!email) return json({ error: "email_needed" }, 400)
      const name = who.kind === "user" ? cleanName(who.name) : cleanName(input.name)

      const dayAgo = new Date(Date.now() - 86_400_000).toISOString()
      const { count: today } = await db.from("support_threads").select("id", { count: "exact", head: true }).gte("created_at", dayAgo)
      if ((today ?? 0) >= MAX_NEW_CHATS_PER_DAY) return json({ error: "busy" }, 429)

      const ip = await ipHash()
      if (who.kind === "visitor" && ip) {
        const hourAgo = new Date(Date.now() - 3_600_000).toISOString()
        const { count: fromHere } = await db
          .from("support_threads")
          .select("id", { count: "exact", head: true })
          .eq("ip_hash", ip)
          .gte("created_at", hourAgo)
        if ((fromHere ?? 0) >= MAX_NEW_VISITOR_CHATS_PER_HOUR) return json({ error: "slow_down" }, 429)
      }

      // A visitor's earlier, closed chat keeps its key; a new chat gets a new one.
      const keyHash = who.kind === "visitor" ? await issueVisitorKey() : null
      const { data: created, error } = await db
        .from("support_threads")
        .insert({
          user_id: who.kind === "user" ? who.userId : null,
          visitor_key_hash: keyHash,
          email,
          name,
          page,
          ip_hash: ip,
        })
        .select("id, status, user_last_read_at")
        .single()
      if (error || !created) throw new Error("create_thread")
      thread = created as { id: string; status: string }
    }

    const t = thread!
    const { error: sendError } = await db.from("support_messages").insert({ thread_id: t.id, sender: "user", body })
    if (sendError) throw new Error("insert_message")
    if (page) await db.from("support_threads").update({ page }).eq("id", t.id)

    return json({ ok: true, thread: { id: t.id, status: "open" }, messages: await threadMessages(t.id) })
  } catch (e) {
    console.log(JSON.stringify({ route: "support/messages", error: e instanceof Error ? e.message : "error" }))
    return json({ error: "unavailable" }, 503)
  }
}
