import { afterEach, describe, expect, test, vi } from "vitest"

const inserted: Array<Record<string, unknown>> = []

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
    },
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        inserted.push({ table, ...row })
        return { error: null }
      },
    }),
  })),
}))

vi.mock("@/lib/compliance/session", () => ({
  getComplianceAuth: vi.fn(),
}))

import { POST } from "@/app/api/feedback/route"
import { getComplianceAuth } from "@/lib/compliance/session"
import { resetFeedbackRateLimit } from "@/lib/feedback/rate-limit"

const authMock = vi.mocked(getComplianceAuth)

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
}

const payload = {
  targetType: "analysis",
  targetId: "analysis-9",
  rating: "negative",
  comment: "The cash flow looked optimistic.",
  strategy: "hmo",
  methodologyVersion: "local-legacy",
  scoreTotal: 64,
}

describe("POST /api/feedback", () => {
  const previous = process.env.NEXT_PUBLIC_ENGINE_SOURCE
  const previousUrl = process.env.ANALYZER_API_URL

  afterEach(() => {
    inserted.length = 0
    resetFeedbackRateLimit()
    vi.unstubAllGlobals()
    authMock.mockReset()
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    else process.env.NEXT_PUBLIC_ENGINE_SOURCE = previous
    if (previousUrl === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = previousUrl
  })

  test("writes the columns the reflection agent reads", async () => {
    delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    const res = await post(payload)
    expect(res.status).toBe(201)
    expect(inserted).toHaveLength(1)
    const row = inserted[0]
    expect(row.table).toBe("beta_feedback")
    expect(row.rating).toBe("negative")
    expect(row.comment).toBe("The cash flow looked optimistic.")
    expect(row.strategy).toBe("hmo")
    expect(row.user_id).toBe("user-1")
    expect(row.target_type).toBe("analysis")
    expect(typeof row.created_at).toBe("string")
    expect(Number.isNaN(Date.parse(String(row.created_at)))).toBe(false)
  })

  test("rejects a comment over 1000 characters", async () => {
    delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    const res = await post({ ...payload, comment: "a".repeat(1001) })
    expect(res.status).toBe(400)
    expect(inserted).toHaveLength(0)
  })

  test("limits a user to 20 submissions a minute", async () => {
    delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    for (let i = 0; i < 20; i++) {
      const res = await post(payload)
      expect(res.status).toBe(201)
    }
    const blocked = await post(payload)
    expect(blocked.status).toBe(429)
  })

  test("flask mode forwards to /v1/feedback and does not insert locally", async () => {
    process.env.NEXT_PUBLIC_ENGINE_SOURCE = "flask"
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({
      status: "signed_in",
      userId: "user-1",
      email: "a@metalyzi.co.uk",
      accessToken: "user-access-jwt",
    })
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: "fb-1" }), { status: 201, headers: { "Content-Type": "application/json" } }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const res = await post(payload)
    expect(res.status).toBe(201)
    expect(inserted).toHaveLength(0)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://flask.test/v1/feedback")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer user-access-jwt")
    expect(JSON.parse(String(init.body))).toMatchObject({
      rating: "negative",
      comment: "The cash flow looked optimistic.",
      strategy: "hmo",
      targetType: "analysis",
    })
  })
})
