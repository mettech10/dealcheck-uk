/**
 * Live chat with the Metusa team: the pure rules shared by the routes, the
 * page and the tests. No secrets and no I/O here.
 */

export const MAX_BODY = 4000
export const MAX_NAME = 80
/** Messages one chat may send in ten minutes. */
export const MAX_PER_TEN_MINUTES = 20
/** New chats one visitor's address may start in an hour. */
export const MAX_NEW_VISITOR_CHATS_PER_HOUR = 3
/** New chats across the site in a day, as a guard against floods. */
export const MAX_NEW_CHATS_PER_DAY = 200

export const VISITOR_COOKIE = "mz_support"
export const VISITOR_KEY_RE = /^[A-Za-z0-9_-]{43}$/

export interface ChatMessage {
  id: string
  sender: "user" | "owner"
  body: string
  created_at: string
}

export interface ChatThread {
  id: string
  status: "open" | "closed"
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

export function cleanEmail(v: unknown): string | null {
  if (typeof v !== "string") return null
  const e = v.trim().toLowerCase()
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null
}

/** A name as typed, without control characters or markup; null when blank. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null
  const n = v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME)
  return n || null
}

/** The message as typed: control characters dropped, line breaks kept, ends trimmed. */
export function cleanBody(v: unknown): string | null {
  if (typeof v !== "string") return null
  const b = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim()
  return b && b.length <= MAX_BODY ? b : null
}

export function cleanPage(v: unknown): string | null {
  return typeof v === "string" && /^\/[A-Za-z0-9/_-]{0,119}$/.test(v) ? v : null
}

/** How many of the team's replies came after the user last looked. */
export function unreadCount(messages: Pick<ChatMessage, "sender" | "created_at">[], lastRead: string | null): number {
  const since = lastRead ? Date.parse(lastRead) : 0
  return messages.filter((m) => m.sender === "owner" && Date.parse(m.created_at) > since).length
}
