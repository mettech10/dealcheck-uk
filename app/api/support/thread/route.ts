/**
 * GET /api/support/thread[?peek=1]
 * The asker's latest chat with the Metusa team and its messages. Opening it
 * counts as reading the replies, unless `peek=1` (the unread badge).
 */
import { json, latestThread, markRead, threadMessages, whoIsAsking } from "@/lib/support-chat/server"
import { unreadCount } from "@/lib/support-chat/rules"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const peek = new URL(req.url).searchParams.get("peek") === "1"
  const who = await whoIsAsking()
  const signedIn = who.kind === "user"
  try {
    const thread = await latestThread(who)
    if (!thread) return json({ signedIn, thread: null, messages: [], unread: 0 })
    const messages = await threadMessages(thread.id)
    const unread = unreadCount(messages, thread.user_last_read_at)
    if (!peek && unread) await markRead(thread.id)
    return json({ signedIn, thread: { id: thread.id, status: thread.status }, messages: peek ? [] : messages, unread })
  } catch {
    return json({ error: "unavailable" }, 503)
  }
}
