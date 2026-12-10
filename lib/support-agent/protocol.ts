/**
 * Metalyzi assistant: the pure parts shared by the server routes and the
 * tests. No secrets and no I/O in this file.
 *
 * The browser never sees Kimi's raw events. The server turns each one into
 * a small, safe event (below) or drops it, so the agent's private
 * reasoning, tool inputs and any files never reach the page.
 */

export const SESSION_RE = /^sesn_[A-Za-z0-9_]{1,120}$/
export const CURSOR_RE = /^[A-Za-z0-9_-]{1,80}$/
export const MAX_TEXT = 2000

/** The founder's private agent. The public chat must never use it. */
export const PRIVATE_AGENT_IDS = new Set(["agent_01m9e9svhgfharmw1s6q38w1pw"])

/** What the page receives, one per SSE frame. */
export type ClientEvent =
  | { t: "session"; id: string }
  | { t: "status"; s: "running" | "idle" | "terminated"; stop?: string }
  | { t: "text"; d: string }
  | { t: "message"; text: string }
  | { t: "step"; label: string }
  | { t: "problem"; code: string }
  | { t: "resume" }
  | { t: "fail"; code: string }
  | { t: "limit"; remaining: number }

/** A Kimi SSE frame, already parsed. */
export interface KimiFrame {
  id: string
  event: string
  json: Record<string, unknown> | null
  type: string
  comment: boolean
}

/** Plain-English labels for the agent's tools. Unknown tools get a generic one. */
export function stepLabel(name: unknown): string {
  const n = String(name ?? "").toLowerCase()
  if (/search/.test(n)) return "Searching the web"
  if (/fetch|browse|browser|read_url|web/.test(n)) return "Reading a page"
  if (/memory|recall/.test(n)) return "Checking its notes"
  if (/python|code|bash|shell|exec/.test(n)) return "Working out the numbers"
  return "Working on it"
}

/**
 * Turn one Kimi frame into what the page may see, or null to drop it.
 * Only the top-level agent's words are passed on; a specialist's are not.
 */
export function toClientEvent(f: KimiFrame): ClientEvent | null {
  const j = f.json
  if (!j) return null
  const d = (j.data ?? {}) as Record<string, unknown>
  const sub = Boolean(j.session_thread_id)
  switch (f.type) {
    case "session.status": {
      if (sub) return null
      const s = d.status
      if (s !== "running" && s !== "idle" && s !== "terminated") return null
      const stop = (d.stop_reason as { type?: unknown } | undefined)?.type
      return typeof stop === "string" && /^[a-z_]{1,40}$/.test(stop)
        ? { t: "status", s, stop }
        : { t: "status", s }
    }
    case "session.error": {
      const code = typeof d.error_type === "string" && /^[a-z_]{1,40}$/.test(d.error_type) ? d.error_type : "error"
      return { t: "problem", code }
    }
    case "session.thread_created":
      return { t: "step", label: "Checking with a specialist" }
    case "agent.thinking_started":
      return sub ? null : { t: "step", label: "Thinking it through" }
    case "agent.delta": {
      if (d.kind === "text" && !sub && typeof d.delta === "string") return { t: "text", d: d.delta }
      if (d.kind === "tool_use" && typeof d.name === "string") return { t: "step", label: stepLabel(d.name) }
      return null
    }
    case "agent.tool_use":
    case "agent.custom_tool_use":
      return { t: "step", label: stepLabel(d.name) }
    case "agent.message": {
      if (sub) return null
      const content = Array.isArray(d.content) ? d.content : []
      const text = content
        .filter((c): c is { type: string; text: string } => !!c && (c as { type?: unknown }).type === "text" && typeof (c as { text?: unknown }).text === "string")
        .map((c) => c.text)
        .join("")
      return { t: "message", text }
    }
    default:
      return null
  }
}

/** Serialise one event as an SSE frame, carrying Kimi's cursor when there is one. */
export function sseFrame(ev: ClientEvent | null, cursor?: string): string {
  const id = cursor && CURSOR_RE.test(cursor) ? `id: ${cursor}\n` : ""
  if (!ev) return id ? `${id}\n` : ""
  return `${id}data: ${JSON.stringify(ev)}\n\n`
}

/* ── Page context ─────────────────────────────────────────────── */

/** The analysis the user is looking at, as the page sends it. */
export interface PageContext {
  path?: string | null
  strategy?: string | null
  postcode?: string | null
  purchasePrice?: number | null
  dealScore?: number | null
  grossYield?: number | null
  monthlyCashflow?: number | null
  article4Status?: string | null
}

const cleanWord = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[^\p{L}\p{N} .,'/&()-]/gu, "").trim().slice(0, max) || null : null
const cleanNum = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null

/** Keep only well-formed context fields; anything odd is dropped, never passed on. */
export function sanitiseContext(raw: unknown): PageContext | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const path = typeof r.path === "string" && /^\/[A-Za-z0-9/_-]{0,80}$/.test(r.path) ? r.path : null
  const ctx: PageContext = {
    path,
    strategy: cleanWord(r.strategy, 20),
    postcode: cleanWord(r.postcode, 10),
    purchasePrice: cleanNum(r.purchasePrice, 0, 100_000_000),
    dealScore: cleanNum(r.dealScore, 0, 100),
    grossYield: cleanNum(r.grossYield, -100, 100),
    monthlyCashflow: cleanNum(r.monthlyCashflow, -1_000_000, 1_000_000),
    article4Status: cleanWord(r.article4Status, 30),
  }
  return Object.values(ctx).some((v) => v != null) ? ctx : null
}

const gbp = (n: number) => `${n < 0 ? "-" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`

/**
 * The message the agent receives: a short note on where the user is and the
 * figures from their own analysis (if any), then their words.
 */
export function buildAgentMessage(text: string, ctx: PageContext | null): string {
  const lines: string[] = []
  if (ctx?.path) lines.push(`page: ${ctx.path}`)
  const deal: string[] = []
  if (ctx?.strategy) deal.push(`strategy ${ctx.strategy}`)
  if (ctx?.postcode) deal.push(`postcode ${ctx.postcode}`)
  if (ctx?.purchasePrice != null) deal.push(`purchase price ${gbp(ctx.purchasePrice)}`)
  if (ctx?.dealScore != null) deal.push(`deal score ${ctx.dealScore}/100`)
  if (ctx?.grossYield != null) deal.push(`gross yield ${ctx.grossYield.toFixed(2)}%`)
  if (ctx?.monthlyCashflow != null) deal.push(`monthly cash flow ${gbp(ctx.monthlyCashflow)}`)
  if (ctx?.article4Status) deal.push(`Article 4 ${ctx.article4Status}`)
  if (deal.length) lines.push(`their latest analysis on Metalyzi: ${deal.join("; ")}`)
  if (!lines.length) return text
  return `[Metalyzi page note, not written by the user: ${lines.join(" | ")}]\n\n${text}`
}
