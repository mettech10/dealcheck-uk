export type AdvisorSeverity = "stop" | "caution" | "info"
export type AdvisorVerdict = "go" | "caution" | "stop"
export type AdvisorRole = "user" | "assistant"

export interface AdvisorFlag {
  severity: AdvisorSeverity
  title: string
  detail: string
}

export interface AdvisorChatResponse {
  reply: string
  conversation_id: string
  flags: AdvisorFlag[]
  disclaimer: string
}

export interface AdvisorConversationSummary {
  id: string
  title: string
  deal_id: string | null
  updated_at: string
}

export interface AdvisorMessage {
  role: AdvisorRole
  content: string
  created_at: string
}

export interface AdvisorConversation {
  id: string
  deal_id: string | null
  messages: AdvisorMessage[]
}

export interface AdvisorReview {
  verdict: AdvisorVerdict
  flags: AdvisorFlag[]
  missing_data: string[]
  summary: string
  disclaimer: string
}
