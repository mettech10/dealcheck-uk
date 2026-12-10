/**
 * GET /api/support-agent/status
 * Whether the Metalyzi assistant is switched on, whether the caller is
 * signed in, and how many messages they have left today.
 */
import { currentUserId, isConfigured, json, usedToday, userDailyLimit } from "@/lib/support-agent/server"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!isConfigured()) return json({ enabled: false })
  const userId = await currentUserId()
  if (!userId) return json({ enabled: true, signedIn: false })
  const limit = userDailyLimit()
  let used = 0
  try {
    used = await usedToday(userId)
  } catch {
    used = 0
  }
  return json({ enabled: true, signedIn: true, limit, remaining: Math.max(0, limit - used) })
}
