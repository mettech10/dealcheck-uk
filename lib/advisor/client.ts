import { ADVISOR_BFF_PREFIX } from "@/lib/advisor/flag"
import {
  ADVISOR_RATE_LIMIT_MESSAGE,
  ADVISOR_UNAVAILABLE_MESSAGE,
  safeUpgradeHref,
} from "@/lib/advisor/copy"
import {
  isAdvisorRateLimit,
  messageFromBody,
  parseChatResponse,
  parseConversation,
  parseConversationList,
  parseReview,
} from "@/lib/advisor/parse"
import type {
  AdvisorChatResponse,
  AdvisorConversation,
  AdvisorConversationSummary,
  AdvisorReview,
} from "@/lib/advisor/types"

export type AdvisorErrorKind = "unavailable" | "rate_limit" | "unauthorized" | "error"

export class AdvisorClientError extends Error {
  readonly kind: AdvisorErrorKind
  readonly status: number
  readonly upgradeHref: string | null

  constructor(
    message: string,
    opts: { kind: AdvisorErrorKind; status: number; upgradeHref?: string | null },
  ) {
    super(message)
    this.name = "AdvisorClientError"
    this.kind = opts.kind
    this.status = opts.status
    this.upgradeHref = opts.upgradeHref ?? null
  }
}

function unavailable(status: number): AdvisorClientError {
  return new AdvisorClientError(ADVISOR_UNAVAILABLE_MESSAGE, {
    kind: "unavailable",
    status,
  })
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return null
  }
}

async function advisorRequest<T>(
  path: string,
  init: RequestInit,
  parse: (body: unknown) => T | null,
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${ADVISOR_BFF_PREFIX}${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw unavailable(0)
  }

  const body = await readJson(res)

  if (isAdvisorRateLimit(res.status, body)) {
    throw new AdvisorClientError(messageFromBody(body) ?? ADVISOR_RATE_LIMIT_MESSAGE, {
      kind: "rate_limit",
      status: 429,
      upgradeHref: safeUpgradeHref(
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>).upgrade_href
          : null,
      ),
    })
  }

  if (res.status === 401) {
    throw new AdvisorClientError(
      messageFromBody(body) ?? "Sign in again to use the Advisor.",
      { kind: "unauthorized", status: 401 },
    )
  }

  if (res.status >= 500 || res.status === 0) {
    throw unavailable(res.status)
  }

  const row =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null
  if (row?.error === "advisor_unavailable") {
    throw unavailable(res.status)
  }

  if (!res.ok) {
    throw new AdvisorClientError(messageFromBody(body) ?? "Advisor request failed.", {
      kind: "error",
      status: res.status,
    })
  }

  const parsed = parse(body)
  if (parsed == null) throw unavailable(res.status)
  return parsed
}

export function advisorChat(input: {
  message: string
  deal_id?: string | null
  conversation_id?: string | null
}): Promise<AdvisorChatResponse> {
  const payload: Record<string, string> = { message: input.message }
  if (input.deal_id) payload.deal_id = input.deal_id
  if (input.conversation_id) payload.conversation_id = input.conversation_id
  return advisorRequest(
    "/chat",
    { method: "POST", body: JSON.stringify(payload) },
    parseChatResponse,
  )
}

export function listAdvisorConversations(): Promise<AdvisorConversationSummary[]> {
  return advisorRequest("/conversations", { method: "GET" }, parseConversationList)
}

export function getAdvisorConversation(id: string): Promise<AdvisorConversation> {
  return advisorRequest(
    `/conversations/${encodeURIComponent(id)}`,
    { method: "GET" },
    parseConversation,
  )
}

export function requestAdvisorReview(dealId: string): Promise<AdvisorReview> {
  return advisorRequest(
    "/review",
    { method: "POST", body: JSON.stringify({ deal_id: dealId }) },
    parseReview,
  )
}
