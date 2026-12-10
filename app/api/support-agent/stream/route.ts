/**
 * GET /api/support-agent/stream?session=…&cursor=…
 * Picks a turn back up from the last cursor the page saw, after a dropped
 * connection or the hand-over before Vercel's time limit.
 */
import { currentUserId, isConfigured, json, openStream, ownsSession, relay, sseResponse } from "@/lib/support-agent/server"
import { CURSOR_RE, SESSION_RE } from "@/lib/support-agent/protocol"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 300

export async function GET(req: Request) {
  if (!isConfigured()) return json({ error: "not_configured" }, 503)
  const userId = await currentUserId()
  if (!userId) return json({ error: "unauthenticated" }, 401)

  const url = new URL(req.url)
  const session = url.searchParams.get("session") || ""
  const cursor = url.searchParams.get("cursor") || ""
  if (!SESSION_RE.test(session)) return json({ error: "bad_session" }, 400)
  if (!CURSOR_RE.test(cursor)) return json({ error: "bad_cursor" }, 400)
  if (!(await ownsSession(userId, session))) return json({ error: "not_found" }, 404)

  const ctl = new AbortController()
  req.signal.addEventListener("abort", () => ctl.abort(), { once: true })
  const up = await openStream(session, cursor, ctl.signal).catch(() => null)
  if (!up || !up.ok || !up.body) {
    ctl.abort()
    return json({ error: "agent_unavailable" }, 502)
  }
  const upBody = up.body
  return sseResponse(async (write) => {
    try {
      await relay(upBody, write, { active: true, abort: () => ctl.abort() })
    } finally {
      ctl.abort()
    }
  }, ctl.signal)
}
