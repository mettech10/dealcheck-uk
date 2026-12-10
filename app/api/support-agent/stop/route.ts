/**
 * POST /api/support-agent/stop  { session }
 * The stop button: asks Kimi to interrupt the agent's current turn.
 */
import { currentUserId, interrupt, isConfigured, json, ownsSession } from "@/lib/support-agent/server"
import { SESSION_RE } from "@/lib/support-agent/protocol"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (!isConfigured()) return json({ error: "not_configured" }, 503)
  const userId = await currentUserId()
  if (!userId) return json({ error: "unauthenticated" }, 401)
  const body = (await req.json().catch(() => null)) as { session?: unknown } | null
  const session = typeof body?.session === "string" ? body.session : ""
  if (!SESSION_RE.test(session)) return json({ error: "bad_session" }, 400)
  if (!(await ownsSession(userId, session))) return json({ error: "not_found" }, 404)
  try {
    const r = await interrupt(session)
    return json(r.ok ? { ok: true } : { error: "stop_failed" }, r.ok ? 200 : 502)
  } catch {
    return json({ error: "agent_unavailable" }, 502)
  }
}
