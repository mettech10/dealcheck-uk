/** Policy order from Flask `advisor/flags.py`. */
export const ADVISOR_FLAG_ORDER = [
  "permission_legality",
  "stale_law",
  "refinance_75",
  "cashflow",
  "roi",
  "valuation",
  "demand",
  "missing_data",
] as const

export type AdvisorFlagCode = (typeof ADVISOR_FLAG_ORDER)[number]
export type AdvisorSeverity = "deal_killer" | "warning" | "info"
export type AdvisorVerdict = "go" | "caution" | "stop"
export type AdvisorRole = "user" | "assistant"
export type AdvisorSource = "model" | "fallback"

export interface AdvisorFlag {
  code: AdvisorFlagCode
  severity: AdvisorSeverity
  title: string
  detail: string
}

export interface AdvisorChatResponse {
  reply: string
  conversation_id: string
  flags: AdvisorFlag[]
  disclaimer: string
  deal_id: string | null
  topics: string[]
}

export interface AdvisorConversationSummary {
  id: string
  title: string
  deal_id: string | null
  deal_source: string | null
  created_at: string
  updated_at: string
}

export interface AdvisorMessage {
  id: string
  role: AdvisorRole
  content: string
  flags: AdvisorFlag[]
  created_at: string
}

export interface AdvisorConversation extends AdvisorConversationSummary {
  messages: AdvisorMessage[]
}

export interface AdvisorReview {
  deal_id: string
  verdict: AdvisorVerdict
  verdict_label: string
  flags: AdvisorFlag[]
  missing_data: string[]
  explanation: string
  disclaimer: string
  topics: string[]
  source: AdvisorSource
}
