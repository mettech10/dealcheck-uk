/**
 * Metalyzi assistant: server-only helpers. The Kimi key never leaves the
 * server, and every route checks the signed-in user owns the session.
 *
 * Settings (Vercel environment variables):
 *   SUPPORT_AGENT_KIMI_API_KEY         Kimi console, API keys (use its own key)
 *   SUPPORT_AGENT_KIMI_AGENT_ID        the public Metalyzi agent (never the private one)
 *   SUPPORT_AGENT_KIMI_ENVIRONMENT_ID  that agent's environment
 *   SUPPORT_AGENT_DAILY_LIMIT          messages per user per day (default 20)
 *   SUPPORT_AGENT_GLOBAL_DAILY_LIMIT   messages for everyone per day (default 300)
 *   KIMI_BASE_URL                      optional
 *   NEXT_PUBLIC_SUPPORT_AGENT=on       shows the assistant on the chat icon
 */

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  CURSOR_RE,
  PRIVATE_AGENT_IDS,
  SESSION_RE,
  sseFrame,
  toClientEvent,
  type ClientEvent,
  type KimiFrame,
} from "./protocol"

const BASE = process.env.KIMI_BASE_URL || "https://api.moonshot.ai"

const cfg = () => ({
  key: process.env.SUPPORT_AGENT_KIMI_API_KEY || "",
  agent: process.env.SUPPORT_AGENT_KIMI_AGENT_ID || "",
  env: process.env.SUPPORT_AGENT_KIMI_ENVIRONMENT_ID || "",
})

const intEnv = (name: string, dflt: number) => {
  const n = Number.parseInt(process.env[name] || "", 10)
  return Number.isFinite(n) && n > 0 ? n : dflt
}
export const userDailyLimit = () => intEnv("SUPPORT_AGENT_DAILY_LIMIT", 20)
export const globalDailyLimit = () => intEnv("SUPPORT_AGENT_GLOBAL_DAILY_LIMIT", 300)

/** Configured, and not pointed at the founder's private agent. */
export function isConfigured(): boolean {
  const c = cfg()
  return Boolean(c.key && c.agent && c.env && !PRIVATE_AGENT_IDS.has(c.agent))
}

const kimiHeaders = (extra: Record<string, string> = {}) => ({
  Authorization: `Bearer ${cfg().key}`,
  "kimi-api-version": "2026-09-01-beta",
  ...extra,
})

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

export async function currentUserId(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    return data.user?.id ?? null
  } catch {
    return null
  }
}

/* ── Database ─────────────────────────────────────────────────── */

export async function ownsSession(userId: string, session: string): Promise<boolean> {
  if (!SESSION_RE.test(session)) return false
  const { data } = await createAdminClient()
    .from("support_agent_sessions")
    .select("session_id")
    .eq("session_id", session)
    .eq("user_id", userId)
    .maybeSingle()
  return Boolean(data)
}

async function recordSession(userId: string, session: string) {
  const { error } = await createAdminClient()
    .from("support_agent_sessions")
    .insert({ session_id: session, user_id: userId })
  if (error) throw new Error("record_session")
}

export type Take = { allowed: boolean; used: number; reason: string | null }

export async function takeMessage(userId: string): Promise<Take> {
  const { data, error } = await createAdminClient().rpc("support_agent_take_message", {
    p_user: userId,
    p_user_limit: userDailyLimit(),
    p_global_limit: globalDailyLimit(),
  })
  if (error) throw new Error("usage")
  const row = (Array.isArray(data) ? data[0] : data) as Take | undefined
  return row ?? { allowed: false, used: 0, reason: "usage" }
}

export async function usedToday(userId: string): Promise<number> {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date())
  const { data } = await createAdminClient()
    .from("support_agent_usage")
    .select("messages")
    .eq("user_id", userId)
    .eq("day", day)
    .maybeSingle()
  return (data as { messages?: number } | null)?.messages ?? 0
}

/* ── Kimi ─────────────────────────────────────────────────────── */

/** A fresh chat for the public agent. No memory store is ever attached. */
export async function createSession(userId: string, signal: AbortSignal): Promise<string> {
  const c = cfg()
  const r = await fetch(`${BASE}/v1/sessions`, {
    method: "POST",
    headers: kimiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      agent_id: c.agent,
      environment_id: c.env,
      title: "Metalyzi",
      metadata: { channel: "metalyzi" },
    }),
    signal,
  })
  const d = (await r.json().catch(() => ({}))) as { id?: unknown }
  if (!r.ok || typeof d.id !== "string" || !SESSION_RE.test(d.id)) {
    throw Object.assign(new Error("session"), { status: r.status })
  }
  await recordSession(userId, d.id)
  return d.id
}

export const openStream = (session: string, cursor: string, signal: AbortSignal) =>
  fetch(
    `${BASE}/v1/sessions/${session}/events/stream?cursor=${encodeURIComponent(cursor)}&include_deltas=true`,
    { headers: kimiHeaders({ Accept: "text/event-stream" }), signal },
  )

export const sendMessage = (session: string, text: string, signal: AbortSignal) =>
  fetch(`${BASE}/v1/sessions/${session}/events`, {
    method: "POST",
    headers: kimiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ events: [{ type: "user.message", data: { content: [{ type: "text", text }] } }] }),
    signal,
  })

export const interrupt = (session: string) =>
  fetch(`${BASE}/v1/sessions/${session}/events`, {
    method: "POST",
    headers: kimiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ events: [{ type: "user.interrupt" }] }),
    signal: AbortSignal.timeout(8000),
  })

/** Split Kimi's SSE body into frames. */
export async function* frames(body: ReadableStream<Uint8Array>): AsyncGenerator<KimiFrame> {
  const dec = new TextDecoder()
  const reader = body.getReader()
  let buf = ""
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, "\n")
      let k: number
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const raw = buf.slice(0, k)
        buf = buf.slice(k + 2)
        if (!raw.trim()) continue
        let id = ""
        let event = ""
        let data = ""
        for (const ln of raw.split("\n")) {
          if (ln.startsWith("id:")) id = ln.slice(3).trim()
          else if (ln.startsWith("event:")) event = ln.slice(6).trim()
          else if (ln.startsWith("data:")) data += (data ? "\n" : "") + ln.slice(5).replace(/^ /, "")
        }
        let j: Record<string, unknown> | null = null
        if (data) {
          try {
            j = JSON.parse(data)
          } catch {
            j = null
          }
        }
        const type = (j && typeof j.type === "string" ? j.type : "") || event || ""
        yield { id, event, json: j, type, comment: raw.startsWith(":") }
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export interface RelayResult {
  reason: string
  textFrames: number
}

/**
 * Pass the agent's turn to the page, filtered, until it goes idle. Kimi's
 * stream never closes by itself, so this ends the turn itself, and before
 * Vercel's limit it tells the page to pick up from the last cursor.
 */
export async function relay(
  body: ReadableStream<Uint8Array>,
  write: (s: string) => boolean,
  o: { active?: boolean; onControl?: () => void; abort: () => void; deadlineMs?: number },
): Promise<RelayResult> {
  const st: RelayResult = { reason: "upstream_closed", textFrames: 0 }
  let active = Boolean(o.active)
  const timer = setTimeout(() => {
    st.reason = "deadline"
    o.abort()
  }, o.deadlineMs ?? 270_000)
  try {
    for await (const f of frames(body)) {
      if (f.type === "control" && o.onControl) o.onControl()
      const ev = toClientEvent(f)
      const cursor = f.id && CURSOR_RE.test(f.id) ? f.id : undefined
      const out = f.comment && !cursor ? ": hb\n\n" : sseFrame(ev, cursor)
      if (out && !write(out)) {
        st.reason = "client_gone"
        break
      }
      if (ev?.t === "text") st.textFrames++
      const top = !(f.json && f.json.session_thread_id)
      if (f.type === "session.status" && top) {
        const s = (f.json?.data as { status?: string } | undefined)?.status
        if (s === "running") active = true
        else if ((s === "idle" && active) || s === "terminated") {
          st.reason = s
          break
        }
      } else if (f.type.startsWith("agent.")) active = true
      else if (f.event === "error" || (f.json && f.json.error && !f.json.type)) {
        st.reason = "kimi_error"
        break
      }
    }
  } catch {
    if (st.reason === "upstream_closed") st.reason = "read_failed"
  }
  clearTimeout(timer)
  if (["deadline", "upstream_closed", "read_failed"].includes(st.reason)) write(sseFrame({ t: "resume" }))
  if (st.reason === "kimi_error") write(sseFrame({ t: "fail", code: "kimi_error" }))
  return st
}

/** An SSE response whose body the caller fills in through `write`. */
export function sseResponse(run: (write: (s: string) => boolean, signal: AbortSignal) => Promise<void>, signal: AbortSignal) {
  const enc = new TextEncoder()
  let closed = false
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (s: string) => {
        if (closed) return false
        try {
          controller.enqueue(enc.encode(s))
          return true
        } catch {
          closed = true
          return false
        }
      }
      write(": open\n\n")
      try {
        await run(write, signal)
      } finally {
        if (!closed) {
          closed = true
          try {
            controller.close()
          } catch {}
        }
      }
    },
    cancel() {
      closed = true
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}

export const send = (write: (s: string) => boolean, ev: ClientEvent) => write(sseFrame(ev))
