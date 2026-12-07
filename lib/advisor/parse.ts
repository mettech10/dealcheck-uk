import { disclaimerText } from "@/lib/advisor/copy"
import type {
  AdvisorChatResponse,
  AdvisorConversation,
  AdvisorConversationSummary,
  AdvisorFlag,
  AdvisorMessage,
  AdvisorReview,
  AdvisorRole,
  AdvisorSeverity,
  AdvisorVerdict,
} from "@/lib/advisor/types"

const SEVERITY_RANK: Record<AdvisorSeverity, number> = {
  stop: 0,
  caution: 1,
  info: 2,
}

const VERDICTS = new Set<AdvisorVerdict>(["go", "caution", "stop"])

/** Stable order: stop, then caution, then info. Ties keep the API order. */
export function orderAdvisorFlags(flags: AdvisorFlag[]): AdvisorFlag[] {
  return flags
    .map((flag, index) => ({ flag, index }))
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.flag.severity] - SEVERITY_RANK[b.flag.severity] ||
        a.index - b.index,
    )
    .map(({ flag }) => flag)
}

function asRecord(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  return body as Record<string, unknown>
}

function asString(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const text = raw.trim()
  return text ? text : null
}

export function parseAdvisorFlags(raw: unknown): AdvisorFlag[] {
  if (!Array.isArray(raw)) return []
  const flags: AdvisorFlag[] = []
  for (const item of raw) {
    const row = asRecord(item)
    if (!row) continue
    const severity = row.severity
    if (severity !== "stop" && severity !== "caution" && severity !== "info") continue
    flags.push({
      severity,
      title: asString(row.title) ?? "Flag",
      detail: typeof row.detail === "string" ? row.detail : "",
    })
  }
  return orderAdvisorFlags(flags)
}

export function parseChatResponse(body: unknown): AdvisorChatResponse | null {
  const row = asRecord(body)
  if (!row) return null
  const reply = typeof row.reply === "string" ? row.reply : null
  const conversationId = asString(row.conversation_id)
  if (reply == null || !conversationId) return null
  return {
    reply,
    conversation_id: conversationId,
    flags: parseAdvisorFlags(row.flags),
    disclaimer: disclaimerText(typeof row.disclaimer === "string" ? row.disclaimer : null),
  }
}

export function parseConversationList(body: unknown): AdvisorConversationSummary[] | null {
  if (!Array.isArray(body)) return null
  const list: AdvisorConversationSummary[] = []
  for (const item of body) {
    const row = asRecord(item)
    if (!row) continue
    const id = asString(row.id)
    if (!id) continue
    const dealId = asString(row.deal_id)
    list.push({
      id,
      title: asString(row.title) ?? "Conversation",
      deal_id: dealId,
      updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
    })
  }
  return list
}

function parseRole(raw: unknown): AdvisorRole | null {
  if (raw === "user" || raw === "assistant") return raw
  return null
}

export function parseConversation(body: unknown): AdvisorConversation | null {
  const row = asRecord(body)
  if (!row) return null
  const id = asString(row.id)
  if (!id || !Array.isArray(row.messages)) return null
  const messages: AdvisorMessage[] = []
  for (const item of row.messages) {
    const message = asRecord(item)
    if (!message) continue
    const role = parseRole(message.role)
    if (!role || typeof message.content !== "string") continue
    messages.push({
      role,
      content: message.content,
      created_at: typeof message.created_at === "string" ? message.created_at : "",
    })
  }
  return {
    id,
    deal_id: asString(row.deal_id),
    messages,
  }
}

export function parseReview(body: unknown): AdvisorReview | null {
  const row = asRecord(body)
  if (!row) return null
  const verdict = row.verdict
  if (typeof verdict !== "string" || !VERDICTS.has(verdict as AdvisorVerdict)) return null
  const missing = Array.isArray(row.missing_data)
    ? row.missing_data.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : []
  return {
    verdict: verdict as AdvisorVerdict,
    flags: parseAdvisorFlags(row.flags),
    missing_data: missing,
    summary: typeof row.summary === "string" ? row.summary : "",
    disclaimer: disclaimerText(typeof row.disclaimer === "string" ? row.disclaimer : null),
  }
}

const RATE_LIMIT_CODES = new Set([
  "rate_limit",
  "rate_limited",
  "plan_limit",
  "quota_exceeded",
  "advisor_rate_limit",
  "too_many_requests",
])

export function isAdvisorRateLimit(status: number, body: unknown): boolean {
  if (status === 429) return true
  const row = asRecord(body)
  if (!row) return false
  for (const key of ["error", "code"] as const) {
    const value = row[key]
    if (typeof value === "string" && RATE_LIMIT_CODES.has(value.trim().toLowerCase())) {
      return true
    }
  }
  return false
}

export function messageFromBody(body: unknown): string | null {
  const row = asRecord(body)
  if (!row) return null
  return asString(row.message) ?? asString(row.error_description) ?? null
}
