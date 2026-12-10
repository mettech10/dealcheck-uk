import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }))

import { relay } from "@/lib/support-agent/server"

const body = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode(text))
      // Kimi's stream never closes by itself: leave it open
    },
  })

const ev = (id: string, obj: unknown) => `id: ${id}\ndata: ${JSON.stringify(obj)}\n\n`

describe("relay", () => {
  it("passes a filtered turn and stops when the agent goes idle", async () => {
    const out: string[] = []
    const kimi =
      ev("c0", { type: "control" }) +
      ev("c1", { type: "session.status", data: { status: "idle" } }) +
      ev("c2", { type: "session.status", data: { status: "running" } }) +
      ev("c3", { type: "agent.delta", data: { kind: "thinking", delta: "private" } }) +
      ev("c4", { type: "agent.tool_use", data: { name: "web_search", input: { q: "private" } } }) +
      ev("c5", { type: "agent.delta", data: { kind: "text", delta: "Hel" } }) +
      ev("c6", { type: "agent.message", data: { content: [{ type: "text", text: "Hello" }] } }) +
      ev("c7", { type: "session.status", data: { status: "idle", stop_reason: { type: "end_turn" } } }) +
      ev("c8", { type: "agent.delta", data: { kind: "text", delta: "never sent" } })
    const onControl = vi.fn()
    const st = await relay(body(kimi), (s) => (out.push(s), true), { onControl, abort: () => {} })
    const all = out.join("")
    expect(st.reason).toBe("idle")
    expect(onControl).toHaveBeenCalledOnce()
    expect(all).not.toContain("private")
    expect(all).not.toContain("never sent")
    expect(all).toContain('data: {"t":"text","d":"Hel"}')
    expect(all).toContain('data: {"t":"message","text":"Hello"}')
    expect(all).toContain('data: {"t":"step","label":"Searching the web"}')
    expect(all).toContain("id: c3\n\n") // cursor kept for the dropped thinking frame
    expect(all).not.toContain('"t":"resume"')
  })

  it("asks the page to pick up again at the deadline", async () => {
    const out: string[] = []
    let abort = () => {}
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(ev("c1", { type: "session.status", data: { status: "running" } })))
        abort = () => c.error(new Error("aborted"))
      },
    })
    const st = await relay(stream, (s) => (out.push(s), true), { abort: () => abort(), deadlineMs: 20 })
    expect(st.reason).toBe("deadline")
    expect(out.join("")).toContain('data: {"t":"resume"}')
  })

  it("stops when the page has gone", async () => {
    const kimi = ev("c1", { type: "session.status", data: { status: "running" } }) + ev("c2", { type: "agent.delta", data: { kind: "text", delta: "x" } })
    const st = await relay(body(kimi), () => false, { abort: () => {} })
    expect(st.reason).toBe("client_gone")
  })
})
