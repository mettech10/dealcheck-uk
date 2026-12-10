/**
 * POST /api/support-agent/chat  { session?, text, context? }
 *
 * One request per message: counts it against the daily limits, starts a
 * Kimi session if needed (recorded against this user), opens the live
 * stream, sends the message, then passes the agent's turn back filtered.
 */
import {
  createSession,
  currentUserId,
  isConfigured,
  json,
  openStream,
  ownsSession,
  relay,
  send,
  sendMessage,
  sseResponse,
  takeMessage,
  userDailyLimit,
} from "@/lib/support-agent/server"
import { MAX_TEXT, SESSION_RE, buildAgentMessage, sanitiseContext } from "@/lib/support-agent/protocol"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 300

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function POST(req: Request) {
  if (!isConfigured()) return json({ error: "not_configured" }, 503)
  const userId = await currentUserId()
  if (!userId) return json({ error: "unauthenticated" }, 401)

  const body = (await req.json().catch(() => null)) as { session?: unknown; text?: unknown; context?: unknown } | null
  const text = typeof body?.text === "string" ? body.text.trim() : ""
  if (!text || text.length > MAX_TEXT) return json({ error: "bad_text" }, 400)
  let session = body?.session == null ? null : body.session
  if (session != null && (typeof session !== "string" || !SESSION_RE.test(session))) {
    return json({ error: "bad_session" }, 400)
  }
  if (typeof session === "string" && !(await ownsSession(userId, session))) {
    // Not theirs (or no longer known): start a fresh chat rather than touch it.
    session = null
  }

  let take
  try {
    take = await takeMessage(userId)
  } catch {
    return json({ error: "usage_unavailable" }, 503)
  }
  if (!take.allowed) {
    return json({ error: take.reason === "global_limit" ? "busy_today" : "limit_reached", remaining: 0 }, 429)
  }
  const remaining = Math.max(0, userDailyLimit() - take.used)
  const wire = buildAgentMessage(text, sanitiseContext(body?.context))

  const ctl = new AbortController()
  req.signal.addEventListener("abort", () => ctl.abort(), { once: true })

  let sid = session as string | null
  try {
    if (!sid) sid = await createSession(userId, ctl.signal)
  } catch (e) {
    const status = (e as { status?: number }).status
    console.log(JSON.stringify({ route: "support-agent/chat", end: "session_failed", status }))
    return json({ error: "agent_unavailable" }, 502)
  }
  const up = await openStream(sid, "now", ctl.signal).catch(() => null)
  if (!up || !up.ok || !up.body) {
    ctl.abort()
    return json({ error: "agent_unavailable" }, 502)
  }
  const t0 = Date.now()
  const upBody = up.body
  const chatId = sid

  return sseResponse(async (write) => {
    send(write, { t: "session", id: chatId })
    send(write, { t: "limit", remaining })
    let ready: () => void = () => {}
    const isReady = new Promise<void>((r) => (ready = r))
    const run = relay(upBody, write, { onControl: () => ready(), abort: () => ctl.abort() })
    const first = await Promise.race([
      isReady.then(() => "ready"),
      run.then(() => "ended"),
      wait(6000).then(() => "slow"),
    ])
    let end = "?"
    try {
      if (first === "ended") {
        send(write, { t: "fail", code: "stream_closed" })
        end = "stream_closed"
        return
      }
      const s = await sendMessage(chatId, wire, ctl.signal)
      if (!s.ok) {
        send(write, { t: "fail", code: `send_failed_${s.status}` })
        ctl.abort()
        end = "send_failed"
        return
      }
      const st = await run
      end = st.reason
    } catch {
      send(write, { t: "fail", code: "unreachable" })
      end = "error"
    } finally {
      ctl.abort()
      // types and timings only, never message content
      console.log(JSON.stringify({ route: "support-agent/chat", new_session: !session, end, ms: Date.now() - t0 }))
    }
  }, ctl.signal)
}
