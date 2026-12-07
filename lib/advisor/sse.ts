/**
 * Assemble Flask `text/event-stream` chat replies.
 * Events: meta, delta {text}, done {conversation_id}.
 */

import { parseChatResponse } from "@/lib/advisor/parse"
import type { AdvisorChatResponse } from "@/lib/advisor/types"

export interface AdvisorSseState {
  conversation_id: string | null
  reply: string
  flags: unknown
  disclaimer: string | null
  deal_id: unknown
  topics: unknown
}

export function emptyAdvisorSseState(): AdvisorSseState {
  return {
    conversation_id: null,
    reply: "",
    flags: [],
    disclaimer: null,
    deal_id: null,
    topics: [],
  }
}

export function parseSseBlock(block: string): { event: string; data: unknown } | null {
  let event = "message"
  const dataLines: string[] = []
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue
    if (line.startsWith("event:")) event = line.slice("event:".length).trim()
    else if (line.startsWith("data:")) dataLines.push(line.slice("data:".length).trim())
  }
  if (!dataLines.length) return null
  try {
    return { event, data: JSON.parse(dataLines.join("\n")) }
  } catch {
    return null
  }
}

export function applyAdvisorSseBlock(state: AdvisorSseState, block: string): AdvisorSseState {
  const parsed = parseSseBlock(block)
  if (!parsed || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    return state
  }
  const data = parsed.data as Record<string, unknown>
  if (parsed.event === "meta") {
    return {
      ...state,
      conversation_id:
        typeof data.conversation_id === "string" ? data.conversation_id : state.conversation_id,
      flags: data.flags ?? state.flags,
      disclaimer: typeof data.disclaimer === "string" ? data.disclaimer : state.disclaimer,
      deal_id: data.deal_id ?? state.deal_id,
      topics: data.topics ?? state.topics,
    }
  }
  if (parsed.event === "delta" && typeof data.text === "string") {
    return { ...state, reply: state.reply + data.text }
  }
  if (parsed.event === "done" && typeof data.conversation_id === "string") {
    return { ...state, conversation_id: data.conversation_id }
  }
  return state
}

/** Split a buffer on blank lines. The last piece may be an incomplete event. */
export function takeCompleteSseBlocks(buffer: string): { blocks: string[]; rest: string } {
  const parts = buffer.split(/\n\n/)
  const rest = parts.pop() ?? ""
  return { blocks: parts.filter((part) => part.trim() !== ""), rest }
}

export function advisorChatFromSse(raw: string): AdvisorChatResponse | null {
  let state = emptyAdvisorSseState()
  const { blocks, rest } = takeCompleteSseBlocks(raw.endsWith("\n\n") ? raw : `${raw}\n\n`)
  for (const block of blocks) state = applyAdvisorSseBlock(state, block)
  if (rest.trim()) state = applyAdvisorSseBlock(state, rest)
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
