import { disclaimerText } from "@/lib/advisor/copy"
import {
  ADVISOR_FLAG_ORDER,
  type AdvisorChatResponse,
  type AdvisorConversation,
  type AdvisorConversationSummary,
  type AdvisorFlag,
  type AdvisorFlagCode,
  type AdvisorMessage,
  type AdvisorReview,
  type AdvisorRole,
  type AdvisorSeverity,
  type AdvisorSource,
  type AdvisorVerdict,
} from "@/lib/advisor/types"

const FLAG_CODES = new Set<string>(ADVISOR_FLAG_ORDER)
const SEVERITIES = new Set<AdvisorSeverity>(["deal_killer", "warning", "info"])
const VERDICTS = new Set<AdvisorVerdict>(["go", "caution", "stop"])

const VERDICT_LABELS: Record<AdvisorVerdict, string> = {
  go: "Looks workable",
  caution: "Conditional",
  stop: "Do not proceed on current facts",
}

function flagOrder(code: string): number {
  const index = ADVISOR_FLAG_ORDER.indexOf(code as AdvisorFlagCode)
  return index === -1 ? ADVISOR_FLAG_ORDER.length : index
}

/** Stable sort into the Flask policy order. Unknown codes stay at the end. */
export function orderAdvisorFlags(flags: AdvisorFlag[]): AdvisorFlag[] {
  return flags
    .map((flag, index) => ({ flag, index }))
    .sort((a, b) => flagOrder(a.flag.code) - flagOrder(b.flag.code) || a.index - b.index)
    .map(({ flag }) => flag)
}

export function verdictLabelFor(verdict: AdvisorVerdict, label?: string | null): string {
  const text = (label ?? "").trim()
  return text || VERDICT_LABELS[verdict]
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

function asTopics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is string => typeof item === "string" && item.trim() !== "")
}

export function parseAdvisorFlags(raw: unknown): AdvisorFlag[] {
  if (!Array.isArray(raw)) return []
  const flags: AdvisorFlag[] = []
  for (const item of raw) {
    const row = asRecord(item)
    if (!row) continue
    const code = asString(row.code)
    const severity = row.severity
    if (!code || !FLAG_CODES.has(code)) continue
    if (typeof severity !== "string" || !SEVERITIES.has(severity as AdvisorSeverity)) continue
    flags.push({
      code: code as AdvisorFlagCode,
      severity: severity as AdvisorSeverity,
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
    deal_id: asString(row.deal_id),
    topics: asTopics(row.topics),
  }
}

function parseConversationSummary(row: Record<string, unknown>): AdvisorConversationSummary | null {
  const id = asString(row.id)
  if (!id) return null
  return {
    id,
    title: asString(row.title) ?? "Conversation",
    deal_id: asString(row.deal_id),
    deal_source: asString(row.deal_source),
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
  }
}

export function parseConversationList(body: unknown): AdvisorConversationSummary[] | null {
  const row = asRecord(body)
  if (!row || !Array.isArray(row.conversations)) return null
  const list: AdvisorConversationSummary[] = []
  for (const item of row.conversations) {
    const conversation = asRecord(item)
    if (!conversation) continue
    const parsed = parseConversationSummary(conversation)
    if (parsed) list.push(parsed)
  }
  return list
}

function parseRole(raw: unknown): AdvisorRole | null {
  if (raw === "user" || raw === "assistant") return raw
  return null
}

export function parseConversation(body: unknown): AdvisorConversation | null {
  const row = asRecord(body)
  if (!row || !Array.isArray(row.messages)) return null
  const summary = parseConversationSummary(row)
  if (!summary) return null
  const messages: AdvisorMessage[] = []
  for (const item of row.messages) {
    const message = asRecord(item)
    if (!message) continue
    const role = parseRole(message.role)
    if (!role || typeof message.content !== "string") continue
    messages.push({
      id: asString(message.id) ?? "",
      role,
      content: message.content,
      flags: parseAdvisorFlags(message.flags),
      created_at: typeof message.created_at === "string" ? message.created_at : "",
    })
  }
  return { ...summary, messages }
}

export function parseReview(body: unknown): AdvisorReview | null {
  const row = asRecord(body)
  if (!row) return null
  const verdict = row.verdict
  const dealId = asString(row.deal_id)
  if (!dealId || typeof verdict !== "string" || !VERDICTS.has(verdict as AdvisorVerdict)) return null
  if (typeof row.explanation !== "string") return null
  const source = row.source
  if (source !== "model" && source !== "fallback") return null
  const missing = Array.isArray(row.missing_data)
    ? row.missing_data.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : []
  const typed = verdict as AdvisorVerdict
  return {
    deal_id: dealId,
    verdict: typed,
    verdict_label: verdictLabelFor(typed, typeof row.verdict_label === "string" ? row.verdict_label : null),
    flags: parseAdvisorFlags(row.flags),
    missing_data: missing,
    explanation: row.explanation,
    disclaimer: disclaimerText(typeof row.disclaimer === "string" ? row.disclaimer : null),
    topics: asTopics(row.topics),
    source: source as AdvisorSource,
  }
}

export function isAdvisorRateLimit(status: number, body: unknown): boolean {
  if (status === 429) return true
  const row = asRecord(body)
  return row?.error === "rate_limited"
}

export function messageFromBody(body: unknown): string | null {
  const row = asRecord(body)
  if (!row) return null
  return asString(row.message)
}

export function errorCode(body: unknown): string | null {
  const row = asRecord(body)
  if (!row || typeof row.error !== "string") return null
  return row.error.trim().toLowerCase()
}

export function usageCount(body: unknown, key: "used" | "limit"): number | null {
  const row = asRecord(body)
  const value = row?.[key]
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

export function planFromBody(body: unknown): string | null {
  const row = asRecord(body)
  return asString(row?.plan)
}
