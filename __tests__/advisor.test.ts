import React from "react"
import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children?: React.ReactNode
  }) => React.createElement("a", { href, ...props }, children),
}))

vi.mock("@/lib/compliance/session", () => ({
  getComplianceAuth: vi.fn(),
}))

import { GET, POST } from "@/app/api/advisor/[...path]/route"
import { AdvisorPanelView } from "@/components/advisor/advisor-panel"
import { AdvisorReviewBody } from "@/components/advisor/advisor-review-card"
import { advisorChat, getAdvisorConversation, listAdvisorConversations, requestAdvisorReview } from "@/lib/advisor/client"
import { ADVISOR_DISCLAIMER, ADVISOR_SUGGESTED_PROMPTS } from "@/lib/advisor/copy"
import { isAdvisorEnabled } from "@/lib/advisor/flag"
import { parseAdvisorMarkdown, safeAdvisorHref } from "@/lib/advisor/markdown"
import { orderAdvisorFlags } from "@/lib/advisor/parse"
import { advisorUpstreamUrl } from "@/lib/advisor/upstream"
import { getComplianceAuth } from "@/lib/compliance/session"

const authMock = vi.mocked(getComplianceAuth)

const signedIn = {
  status: "signed_in" as const,
  userId: "user-1",
  email: "a@metalyzi.co.uk",
  accessToken: "user-access-jwt",
}

function ctx(path: string[]) {
  return { params: Promise.resolve({ path }) }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

const chatPayload = {
  conversation_id: "conv-1",
  reply: "The yield is thin.\n\n- Check the licence\n- **Stress** the rate",
  flags: [
    { code: "demand", severity: "warning", title: "Weak demand evidence", detail: "Ratio is high" },
    { code: "cashflow", severity: "deal_killer", title: "Negative cash flow", detail: "Monthly cash flow is negative" },
  ],
  disclaimer: "Research aid. This is not financial, legal or tax advice.",
  deal_id: "deal-1",
  topics: ["advisor-policy", "law-currency"],
}

describe("advisor flag", () => {
  const orig = process.env.NEXT_PUBLIC_ADVISOR_ENABLED
  afterEach(() => {
    if (orig === undefined) delete process.env.NEXT_PUBLIC_ADVISOR_ENABLED
    else process.env.NEXT_PUBLIC_ADVISOR_ENABLED = orig
  })

  test("defaults off", () => {
    delete process.env.NEXT_PUBLIC_ADVISOR_ENABLED
    expect(isAdvisorEnabled()).toBe(false)
  })

  test("turns on only for explicit truthy values", () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    expect(isAdvisorEnabled()).toBe(true)
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "false"
    expect(isAdvisorEnabled()).toBe(false)
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "0"
    expect(isAdvisorEnabled()).toBe(false)
  })
})

describe("advisor upstream", () => {
  test("targets Flask /v1/advisor on the analyzer origin", () => {
    expect(
      advisorUpstreamUrl("chat", { ANALYZER_API_URL: "https://analyzer.example/" }),
    ).toBe("https://analyzer.example/v1/advisor/chat")
  })
})

describe("advisor markdown", () => {
  test("keeps model HTML as text and drops javascript links", () => {
    expect(safeAdvisorHref("javascript:alert(1)")).toBeNull()
    expect(safeAdvisorHref("data:text/html,hi")).toBeNull()
    expect(safeAdvisorHref("https://www.gov.uk/hmo")).toBe("https://www.gov.uk/hmo")
    const blocks = parseAdvisorMarkdown(
      "See [docs](javascript:alert(1)) and <script>alert(1)</script>",
    )
    expect(JSON.stringify(blocks)).not.toContain("javascript:")
    expect(JSON.stringify(blocks)).toContain("<script>alert(1)</script>")
    const html = renderToStaticMarkup(
      React.createElement(AdvisorPanelView, {
        dealId: "deal-1",
        conversations: [],
        activeConversationId: null,
        messages: [
          {
            role: "assistant",
            content: "Hello <script>alert(1)</script> [click](javascript:alert(1))",
            disclaimer: ADVISOR_DISCLAIMER,
          },
        ],
        sending: false,
        loadingThread: false,
        error: null,
        draft: "",
        onDraft: vi.fn(),
        onSend: vi.fn(),
        onNewChat: vi.fn(),
        onSelectConversation: vi.fn(),
        onRetry: vi.fn(),
      }),
    )
    expect(html).not.toContain("<script")
    expect(html).not.toContain("javascript:")
    expect(html).toContain("not financial, legal or tax advice")
    expect(html).toContain("&lt;script&gt;")
  })
})

describe("advisor review card", () => {
  test("shows verdict_label, flags in policy order, missing data and the disclaimer", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdvisorReviewBody, {
        state: {
          status: "ready",
          review: {
            deal_id: "deal-1",
            verdict: "caution",
            verdict_label: "Conditional",
            flags: [
              { code: "missing_data", severity: "info", title: "Missing data", detail: "Engine figures are absent" },
              { code: "permission_legality", severity: "deal_killer", title: "Article 4 direction", detail: "HMO conversion restricted" },
              { code: "demand", severity: "warning", title: "Weak demand evidence", detail: "Budget the fee" },
            ],
            missing_data: ["EPC band", "Room sizes"],
            explanation: "Hold off until the licence is clear.",
            disclaimer: "This is not financial, legal or tax advice.",
            topics: ["advisor-policy"],
            source: "model",
          },
        },
      }),
    )
    expect(html).toContain('data-advisor-verdict="caution"')
    expect(html).toContain("Conditional")
    const flags = [...html.matchAll(/data-advisor-flag="([a-z0-9_]+)"/g)].map((match) => match[1])
    expect(flags).toEqual(["permission_legality", "demand", "missing_data"])
    expect(html).toContain('data-advisor-severity="deal_killer"')
    expect(html).toContain('data-advisor-severity="warning"')
    expect(html).toContain('data-advisor-severity="info"')
    expect(orderAdvisorFlags([
      { code: "roi", severity: "warning", title: "a", detail: "" },
      { code: "permission_legality", severity: "deal_killer", title: "b", detail: "" },
    ]).map((flag) => flag.code)).toEqual(["permission_legality", "roi"])
    expect(html).toContain("EPC band")
    expect(html).toContain("Room sizes")
    expect(html).toContain("not financial, legal or tax advice")
    expect(html).toContain("Hold off until the licence is clear.")
    expect(html).not.toContain("summary")
  })

  test("rate limit shows used/limit today and an upgrade to Pro", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdvisorReviewBody, {
        state: {
          status: "rate_limit",
          message: "Daily Deal Advisor limit reached for the free plan.",
          upgradeHref: "/account#credits",
          used: 8,
          limit: 8,
        },
      }),
    )
    expect(html).toContain("8/8 today")
    expect(html).toContain('href="/account#credits"')
    expect(html).toContain("Upgrade to Pro")
  })

  test("backend down is a friendly unavailable state", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdvisorReviewBody, {
        state: { status: "unavailable", message: "Advisor unavailable" },
        onRetry: vi.fn(),
      }),
    )
    expect(html).toContain("Advisor unavailable")
    expect(html).not.toContain("stack")
  })
})

describe("advisor panel", () => {
  test("offers a new chat and the suggested prompts", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdvisorPanelView, {
        dealId: "deal-9",
        conversations: [{ id: "c1", title: "Yield check", deal_id: "deal-9", deal_source: "deals", created_at: "", updated_at: "" }],
        activeConversationId: null,
        messages: [],
        sending: false,
        loadingThread: false,
        error: null,
        draft: "",
        onDraft: vi.fn(),
        onSend: vi.fn(),
        onNewChat: vi.fn(),
        onSelectConversation: vi.fn(),
        onRetry: vi.fn(),
      }),
    )
    expect(html).toContain("New chat")
    expect(html).toContain("Asking about this deal")
    expect(html).toContain("Yield check")
    for (const prompt of ADVISOR_SUGGESTED_PROMPTS) {
      expect(html).toContain(prompt)
    }
    expect(html).toContain("not financial, legal or tax advice")
  })
})

describe("advisor client", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("posts chat to the Next proxy, not Flask", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(chatPayload))
    vi.stubGlobal("fetch", fetchMock)
    const result = await advisorChat({ message: "Is this deal worth it?", deal_id: "deal-1" })
    expect(result.reply).toContain("yield")
    expect(result.flags[0]?.code).toBe("cashflow")
    expect(result.flags[0]?.severity).toBe("deal_killer")
    expect(result.deal_id).toBe("deal-1")
    expect(result.topics).toEqual(["advisor-policy", "law-currency"])
    expect(result.disclaimer).toMatch(/not financial, legal or tax advice/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/advisor/chat")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({
      message: "Is this deal worth it?",
      deal_id: "deal-1",
      stream: true,
    })
    expect(String(url)).not.toContain("onrender.com")
  })

  test("maps 429 to a plan limit with the Pro upgrade link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          error: "rate_limited",
          message: "Daily Deal Advisor limit reached for the free plan.",
          plan: "free",
          limit: 8,
          used: 8,
          upgrade_href: "/account#credits",
        }, 429),
      ),
    )
    await expect(requestAdvisorReview("deal-1")).rejects.toMatchObject({
      kind: "rate_limit",
      upgradeHref: "/account#credits",
      message: "Daily Deal Advisor limit reached for the free plan.",
      plan: "free",
      used: 8,
      limit: 8,
    })
  })

  test("fails closed when the proxy is unreachable or the payload is not the contract", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")))
    await expect(listAdvisorConversations()).rejects.toMatchObject({
      kind: "unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true }, 200)))
    await expect(advisorChat({ message: "hi" })).rejects.toMatchObject({
      kind: "unavailable",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "advisor_unavailable", message: "Advisor unavailable" }, 503)),
    )
    await expect(requestAdvisorReview("deal-1")).rejects.toMatchObject({
      kind: "unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "advisor_disabled", message: "Deal Advisor is not enabled." }, 404)),
    )
    await expect(advisorChat({ message: "hi", stream: false })).rejects.toMatchObject({
      kind: "unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "not_found", message: "Conversation not found." }, 404)),
    )
    await expect(getAdvisorConversation("conv-1")).rejects.toMatchObject({
      kind: "error",
      message: "Conversation not found.",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "validation_error", message: "message is required." }, 400)),
    )
    await expect(advisorChat({ message: "", stream: false })).rejects.toMatchObject({
      kind: "error",
      status: 400,
      message: "message is required.",
    })
  })

  test("reads the conversations object and assembles an SSE chat", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        conversations: [
          {
            id: "conv-1",
            deal_id: "deal-1",
            deal_source: "saved_analyses",
            title: "Yield check",
            created_at: "2026-12-07T00:00:00Z",
            updated_at: "2026-12-07T00:00:00Z",
          },
        ],
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const rows = await listAdvisorConversations()
    expect(rows[0]?.deal_source).toBe("saved_analyses")
    expect(fetchMock.mock.calls[0][0]).toBe("/api/advisor/conversations?limit=50")

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse([])))
    await expect(listAdvisorConversations()).rejects.toMatchObject({ kind: "unavailable" })

    const sse = [
      "event: meta",
      `data: ${JSON.stringify({
        conversation_id: "conv-1",
        flags: chatPayload.flags,
        disclaimer: chatPayload.disclaimer,
        deal_id: "deal-1",
        topics: ["cashflow"],
      })}`,
      "",
      "event: delta",
      `data: ${JSON.stringify({ text: "The yield" })}`,
      "",
      "event: delta",
      `data: ${JSON.stringify({ text: " is thin." })}`,
      "",
      "event: done",
      `data: ${JSON.stringify({ conversation_id: "conv-1" })}`,
      "",
    ].join("\n")
    const deltas: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(sse, { headers: { "Content-Type": "text/event-stream" } })),
    )
    const streamed = await advisorChat({ message: "hi" }, { onDelta: (text) => deltas.push(text) })
    expect(streamed.reply).toBe("The yield is thin.")
    expect(deltas.join("")).toBe("The yield is thin.")
    expect(streamed.flags.map((flag) => flag.code)).toEqual(["cashflow", "demand"])
    expect(streamed.topics).toEqual(["cashflow"])
  })
})

describe("advisor proxy route", () => {
  const env = {
    flag: process.env.NEXT_PUBLIC_ADVISOR_ENABLED,
    analyzer: process.env.ANALYZER_API_URL,
    token: process.env.ANALYZER_API_TOKEN,
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    authMock.mockReset()
    if (env.flag === undefined) delete process.env.NEXT_PUBLIC_ADVISOR_ENABLED
    else process.env.NEXT_PUBLIC_ADVISOR_ENABLED = env.flag
    if (env.analyzer === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = env.analyzer
    if (env.token === undefined) delete process.env.ANALYZER_API_TOKEN
    else process.env.ANALYZER_API_TOKEN = env.token
  })

  test("source stays a Bearer proxy and does not call a model", () => {
    const src = readFileSync("app/api/advisor/[...path]/route.ts", "utf8")
    expect(src).toContain("Bearer")
    expect(src).toContain("advisorUpstreamUrl")
    expect(src).not.toMatch(/@anthropic-ai|from ["']ai["']|generateText|openai/)
    expect(src).not.toContain("SUPABASE_SERVICE_ROLE")
  })

  test("flag off returns 404 and does not call Flask", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "false"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const res = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hi" }),
      }),
      ctx(["chat"]),
    )
    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(authMock).not.toHaveBeenCalled()
  })

  test("requires a signed-in user access token", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    authMock.mockResolvedValue({ status: "anon" })
    const anon = await POST(
      new Request("http://localhost/api/advisor/review", {
        method: "POST",
        body: JSON.stringify({ deal_id: "deal-1" }),
      }),
      ctx(["review"]),
    )
    expect(anon.status).toBe(401)
    authMock.mockResolvedValue({ status: "token_missing", userId: "user-1", email: null })
    const missing = await GET(new Request("http://localhost/api/advisor/conversations"), ctx(["conversations"]))
    expect(missing.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("forwards chat, review and conversations with the user Bearer token", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    process.env.ANALYZER_API_URL = "https://analyzer.example"
    process.env.ANALYZER_API_TOKEN = "service-secret-must-not-leak"
    authMock.mockResolvedValue(signedIn)
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(chatPayload))
    vi.stubGlobal("fetch", fetchMock)

    const chat = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Is this deal worth it?", deal_id: "deal-1" }),
      }),
      ctx(["chat"]),
    )
    expect(chat.status).toBe(200)
    expect((await chat.json()).conversation_id).toBe("conv-1")

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        conversations: [{
          id: "conv-1",
          title: "Yield",
          deal_id: "deal-1",
          deal_source: "saved_analyses",
          created_at: "2026-12-07T00:00:00Z",
          updated_at: "2026-12-07T00:00:00Z",
        }],
      }),
    )
    const list = await GET(new Request("http://localhost/api/advisor/conversations?limit=50"), ctx(["conversations"]))
    expect(list.status).toBe(200)
    expect(await list.json()).toMatchObject({ conversations: [{ deal_source: "saved_analyses" }] })

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: "conv-1",
        deal_id: "deal-1",
        deal_source: "saved_analyses",
        title: "Yield",
        created_at: "2026-12-07T00:00:00Z",
        updated_at: "2026-12-07T00:00:00Z",
        messages: [{ id: "m1", role: "user", content: "Hi", flags: [], created_at: "2026-12-07T00:00:00Z" }],
      }),
    )
    const one = await GET(
      new Request("http://localhost/api/advisor/conversations/conv-1"),
      ctx(["conversations", "conv-1"]),
    )
    expect(one.status).toBe(200)

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        deal_id: "deal-1",
        verdict: "go",
        verdict_label: "Looks workable",
        flags: [],
        missing_data: [],
        explanation: "Numbers clear the hurdle.",
        disclaimer: "This is not financial, legal or tax advice.",
        topics: ["advisor-policy"],
        source: "model",
      }),
    )
    const review = await POST(
      new Request("http://localhost/api/advisor/review", {
        method: "POST",
        body: JSON.stringify({ deal_id: "deal-1" }),
      }),
      ctx(["review"]),
    )
    expect(review.status).toBe(200)

    const calls = fetchMock.mock.calls.map((call) => call[0] as string)
    expect(calls).toEqual([
      "https://analyzer.example/v1/advisor/chat",
      "https://analyzer.example/v1/advisor/conversations?limit=50",
      "https://analyzer.example/v1/advisor/conversations/conv-1",
      "https://analyzer.example/v1/advisor/review",
    ])
    for (const call of fetchMock.mock.calls) {
      const headers = call[1].headers as Headers
      expect(headers.get("Authorization")).toBe("Bearer user-access-jwt")
      expect(headers.get("Authorization")).not.toContain("service-secret")
    }
  })

  test("refreshes the session and retries a Flask 401", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    process.env.ANALYZER_API_URL = "https://analyzer.example"
    authMock
      .mockResolvedValueOnce(signedIn)
      .mockResolvedValueOnce({ ...signedIn, accessToken: "refreshed-jwt" })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "Unauthorised" }, 401))
      .mockResolvedValueOnce(jsonResponse(chatPayload))
    vi.stubGlobal("fetch", fetchMock)

    const res = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hi" }),
      }),
      ctx(["chat"]),
    )
    expect(res.status).toBe(200)
    expect(authMock).toHaveBeenLastCalledWith(expect.any(Request), { forceRefresh: true })
    const headers = fetchMock.mock.calls[1][1].headers as Headers
    expect(headers.get("Authorization")).toBe("Bearer refreshed-jwt")
  })

  test("fail closed when Flask is down, and surfaces plan limits", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    process.env.ANALYZER_API_URL = "https://analyzer.example"
    authMock.mockResolvedValue(signedIn)

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")))
    const down = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hi" }),
      }),
      ctx(["chat"]),
    )
    expect(down.status).toBe(503)
    expect(await down.json()).toMatchObject({
      error: "advisor_unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "internal_error", message: "The advisor hit an unexpected error." }, 500)))
    const crashed = await POST(
      new Request("http://localhost/api/advisor/review", {
        method: "POST",
        body: JSON.stringify({ deal_id: "deal-1" }),
      }),
      ctx(["review"]),
    )
    expect(crashed.status).toBe(502)
    expect(await crashed.json()).toMatchObject({
      error: "advisor_unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "storage_unavailable", message: "Supabase is down" }, 503)))
    const storage = await GET(new Request("http://localhost/api/advisor/conversations"), ctx(["conversations"]))
    expect(storage.status).toBe(503)
    expect(await storage.json()).toMatchObject({
      error: "storage_unavailable",
      message: "Advisor unavailable",
    })

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({
        error: "rate_limited",
        message: "Daily Deal Advisor limit reached for the free plan.",
        plan: "free",
        limit: 8,
        used: 8,
      }, 429)),
    )
    const limited = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hi", stream: true }),
      }),
      ctx(["chat"]),
    )
    expect(limited.status).toBe(429)
    expect(await limited.json()).toMatchObject({
      error: "rate_limited",
      plan: "free",
      limit: 8,
      used: 8,
      upgrade_href: "/account#credits",
    })
  })

  test("passes a chat event stream through without parsing it as JSON", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    process.env.ANALYZER_API_URL = "https://analyzer.example"
    authMock.mockResolvedValue(signedIn)
    const sse = "event: delta\ndata: {\"text\":\"Hello\"}\n\nevent: done\ndata: {\"conversation_id\":\"conv-1\"}\n\n"
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } })),
    )
    const res = await POST(
      new Request("http://localhost/api/advisor/chat", {
        method: "POST",
        body: JSON.stringify({ message: "hi", stream: true }),
      }),
      ctx(["chat"]),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    expect(await res.text()).toContain("event: delta")
  })

  test("rejects paths outside the advisor contract", async () => {
    process.env.NEXT_PUBLIC_ADVISOR_ENABLED = "true"
    authMock.mockResolvedValue(signedIn)
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const blocked = await GET(
      new Request("http://localhost/api/advisor/conversations/.."),
      ctx(["conversations", ".."]),
    )
    expect(blocked.status).toBe(404)
    const wrongMethod = await GET(new Request("http://localhost/api/advisor/chat"), ctx(["chat"]))
    expect(wrongMethod.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
