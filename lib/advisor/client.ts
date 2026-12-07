import { ADVISOR_BFF_PREFIX } from "@/lib/advisor/flag"
import {
  ADVISOR_RATE_LIMIT_MESSAGE,
  ADVISOR_UNAVAILABLE_MESSAGE,
  safeUpgradeHref,
} from "@/lib/advisor/copy"
import {
  errorCode,
  isAdvisorRateLimit,
  messageFromBody,
  parseChatResponse,
  parseConversation,
  parseConversationList,
  parseReview,
  planFromBody,
  usageCount,
} from "@/lib/advisor/parse"
import {
  advisorChatFromSse,
  applyAdvisorSseBlock,
  emptyAdvisorSseState,
  takeCompleteSseBlocks,
} from "@/lib/advisor/sse"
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
  readonly used: number | null
  readonly limit: number | null
  readonly plan: string | null

  constructor(
    message: string,
    opts: {
      kind: AdvisorErrorKind
      status: number
      upgradeHref?: string | null
      used?: number | null
      limit?: number | null
      plan?: string | null
    },
  ) {
    super(message)
    this.name = "AdvisorClientError"
    this.kind = opts.kind
    this.status = opts.status
    this.upgradeHref = opts.upgradeHref ?? null
    this.used = opts.used ?? null
    this.limit = opts.limit ?? null
    this.plan = opts.plan ?? null
  }
}

function unavailable(status: number): AdvisorClientError {
  return new AdvisorClientError(ADVISOR_UNAVAILABLE_MESSAGE, {
    kind: "unavailable",
    status,
  })
}

/** Map a Flask `{error, message}` body. Returns null when the response is success. */
export function advisorErrorFromResponse(status: number, body: unknown): AdvisorClientError | null {
  if (isAdvisorRateLimit(status, body)) {
    return new AdvisorClientError(messageFromBody(body) ?? ADVISOR_RATE_LIMIT_MESSAGE, {
      kind: "rate_limit",
      status: 429,
      upgradeHref: safeUpgradeHref(
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>).upgrade_href
          : null,
      ),
      used: usageCount(body, "used"),
      limit: usageCount(body, "limit"),
      plan: planFromBody(body),
    })
  }

  const code = errorCode(body)
  if (status === 401 || code === "unauthorised") {
    return new AdvisorClientError(messageFromBody(body) ?? "Sign in again to use the Advisor.", {
      kind: "unauthorized",
      status: 401,
    })
  }

  if (code === "advisor_disabled" || code === "feature disabled" || (status === 404 && code === "feature disabled")) {
    return unavailable(status)
  }
  if (status === 404 && body && typeof body === "object" && !Array.isArray(body)) {
    const error = (body as Record<string, unknown>).error
    if (error === "Feature disabled") return unavailable(status)
  }

  if (code === "advisor_unavailable" || code === "storage_unavailable" || status === 502 || status === 503 || status >= 500 || status === 0) {
    return unavailable(status || 503)
  }

  if (status < 200 || status >= 300) {
    return new AdvisorClientError(messageFromBody(body) ?? "Advisor request failed.", {
      kind: "error",
      status,
    })
  }

  return null
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return null
  }
}

async function advisorFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${ADVISOR_BFF_PREFIX}${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json, text/event-stream",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw unavailable(0)
  }
}

async function advisorRequest<T>(
  path: string,
  init: RequestInit,
  parse: (body: unknown) => T | null,
): Promise<T> {
  const res = await advisorFetch(path, init)
  const body = await readJson(res)
  const failure = advisorErrorFromResponse(res.status, body)
  if (failure) throw failure
  const parsed = parse(body)
  if (parsed == null) throw unavailable(res.status)
  return parsed
}

export async function readAdvisorEventStream(
  res: Response,
  onDelta?: (text: string) => void,
): Promise<AdvisorChatResponse | null> {
  const applyText = (raw: string) => advisorChatFromSse(raw)

  if (!res.body) return applyText(await res.text())

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let state = emptyAdvisorSseState()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const taken = takeCompleteSseBlocks(buffer)
    buffer = taken.rest
    for (const block of taken.blocks) {
      const next = applyAdvisorSseBlock(state, block)
      if (next.reply !== state.reply) onDelta?.(next.reply.slice(state.reply.length))
      state = next
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) {
    const next = applyAdvisorSseBlock(state, buffer)
    if (next.reply !== state.reply) onDelta?.(next.reply.slice(state.reply.length))
    state = next
  }
  if (!state.conversation_id) return null
  return parseChatResponse({
    conversation_id: state.conversation_id,
    reply: state.reply,
    flags: state.flags,
    disclaimer: state.disclaimer,
    deal_id: state.deal_id,
    topics: state.topics,
  })
}

export async function advisorChat(
  input: {
    message: string
    deal_id?: string | null
    deal_source?: "saved_analyses" | "deals" | "marketplace_deals" | null
    conversation_id?: string | null
    stream?: boolean
  },
  opts?: { onDelta?: (text: string) => void },
): Promise<AdvisorChatResponse> {
  const payload: Record<string, unknown> = {
    message: input.message,
    stream: input.stream !== false,
  }
  if (input.deal_id) payload.deal_id = input.deal_id
  if (input.deal_source) payload.deal_source = input.deal_source
  if (input.conversation_id) payload.conversation_id = input.conversation_id

  const res = await advisorFetch("/chat", {
    method: "POST",
    body: JSON.stringify(payload),
  })
  const type = res.headers.get("content-type") || ""
  if (res.ok && type.includes("text/event-stream")) {
    const parsed = await readAdvisorEventStream(res, opts?.onDelta)
    if (!parsed) throw unavailable(res.status)
    return parsed
  }

  const body = await readJson(res)
  const failure = advisorErrorFromResponse(res.status, body)
  if (failure) throw failure
  const parsed = parseChatResponse(body)
  if (!parsed) throw unavailable(res.status)
  return parsed
}

export function listAdvisorConversations(limit = 50): Promise<AdvisorConversationSummary[]> {
  const safe = Math.max(1, Math.min(Math.floor(limit) || 50, 100))
  return advisorRequest(`/conversations?limit=${safe}`, { method: "GET" }, parseConversationList)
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
