import { describe, expect, it } from "vitest"
import {
  buildAgentMessage,
  sanitiseContext,
  sseFrame,
  stepLabel,
  toClientEvent,
  type KimiFrame,
} from "@/lib/support-agent/protocol"

const f = (type: string, json: Record<string, unknown>, id = "c1"): KimiFrame => ({
  id,
  event: "",
  json: { type, ...json },
  type,
  comment: false,
})

describe("toClientEvent: only safe events reach the page", () => {
  it("passes the top-level agent's words", () => {
    expect(toClientEvent(f("agent.delta", { data: { kind: "text", delta: "Hi" } }))).toEqual({ t: "text", d: "Hi" })
    expect(
      toClientEvent(f("agent.message", { data: { content: [{ type: "text", text: "Done." }, { type: "image", url: "x" }] } })),
    ).toEqual({ t: "message", text: "Done." })
  })

  it("drops the agent's private reasoning", () => {
    expect(toClientEvent(f("agent.delta", { data: { kind: "thinking", delta: "secret plan" } }))).toBeNull()
  })

  it("drops a specialist's words but not its existence", () => {
    expect(toClientEvent(f("agent.delta", { session_thread_id: "t1", data: { kind: "text", delta: "x" } }))).toBeNull()
    expect(toClientEvent(f("agent.message", { session_thread_id: "t1", data: { content: [{ type: "text", text: "x" }] } }))).toBeNull()
    expect(toClientEvent(f("session.thread_created", {}))).toEqual({ t: "step", label: "Checking with a specialist" })
  })

  it("never passes tool inputs or results, only a plain label", () => {
    const ev = toClientEvent(f("agent.tool_use", { data: { name: "web_search", input: { query: "private" } } }))
    expect(ev).toEqual({ t: "step", label: "Searching the web" })
    expect(JSON.stringify(ev)).not.toContain("private")
    expect(toClientEvent(f("agent.tool_result", { data: { structured_content: [{ type: "artifact", id: "arti_1" }] } }))).toBeNull()
  })

  it("passes status and a checked error code", () => {
    expect(toClientEvent(f("session.status", { data: { status: "idle", stop_reason: { type: "end_turn" } } }))).toEqual({
      t: "status",
      s: "idle",
      stop: "end_turn",
    })
    expect(toClientEvent(f("session.status", { data: { status: "weird" } }))).toBeNull()
    expect(toClientEvent(f("session.error", { data: { error_type: "rate_limited" } }))).toEqual({ t: "problem", code: "rate_limited" })
    expect(toClientEvent(f("session.error", { data: { error_type: "<b>x</b>" } }))).toEqual({ t: "problem", code: "error" })
  })
})

describe("sseFrame", () => {
  it("keeps the cursor even for dropped frames", () => {
    expect(sseFrame(null, "abc_1")).toBe("id: abc_1\n\n")
    expect(sseFrame({ t: "resume" })).toBe('data: {"t":"resume"}\n\n')
    expect(sseFrame(null, "bad cursor!")).toBe("")
  })
})

describe("stepLabel", () => {
  it("uses plain words", () => {
    expect(stepLabel("browser_navigate")).toBe("Reading a page")
    expect(stepLabel("python")).toBe("Working out the numbers")
    expect(stepLabel(undefined)).toBe("Working on it")
  })
})

describe("page context", () => {
  it("keeps well-formed fields and drops the rest", () => {
    const ctx = sanitiseContext({
      path: "/analyse",
      strategy: "btl",
      postcode: "M14 5AB",
      purchasePrice: 150000,
      dealScore: 172,
      grossYield: 7.2,
      monthlyCashflow: "lots",
      article4Status: "none <script>",
    })
    expect(ctx).toEqual({
      path: "/analyse",
      strategy: "btl",
      postcode: "M14 5AB",
      purchasePrice: 150000,
      dealScore: null,
      grossYield: 7.2,
      monthlyCashflow: null,
      article4Status: "none script",
    })
    expect(sanitiseContext({ path: "https://evil.example" })).toBeNull()
    expect(sanitiseContext(null)).toBeNull()
  })

  it("adds a labelled note before the user's words", () => {
    const msg = buildAgentMessage("Is this good?", {
      path: "/analyse",
      strategy: "btl",
      purchasePrice: 150000,
      dealScore: 72,
      grossYield: 7.2,
      monthlyCashflow: -50,
    })
    expect(msg).toBe(
      "[Metalyzi page note, not written by the user: page: /analyse | their latest analysis on Metalyzi: strategy btl; purchase price £150,000; deal score 72/100; gross yield 7.20%; monthly cash flow -£50]\n\nIs this good?",
    )
    expect(buildAgentMessage("Hi", null)).toBe("Hi")
  })
})
