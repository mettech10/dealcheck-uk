import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("@/lib/compliance/session", () => ({
  getComplianceAuth: vi.fn(),
}))

import { GET } from "@/app/api/marketplace/deals/route"
import { getComplianceAuth } from "@/lib/compliance/session"
import { canViewMarketplace } from "@/lib/marketplace/badge"

const authMock = vi.mocked(getComplianceAuth)

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("marketplace BFF", () => {
  const pub = process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED
  const server = process.env.MARKETPLACE_ENABLED
  const url = process.env.ANALYZER_API_URL

  afterEach(() => {
    vi.unstubAllGlobals()
    authMock.mockReset()
    if (pub === undefined) delete process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED
    else process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED = pub
    if (server === undefined) delete process.env.MARKETPLACE_ENABLED
    else process.env.MARKETPLACE_ENABLED = server
    if (url === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = url
  })

  test("flag off returns 404 feature_disabled", async () => {
    delete process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED
    delete process.env.MARKETPLACE_ENABLED
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new Request("http://localhost/api/marketplace/deals"))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({
      error: { code: "feature_disabled", message: "Marketplace is not available." },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("the public flag alone does not open the server route", async () => {
    process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED = "true"
    delete process.env.MARKETPLACE_ENABLED
    const res = await GET(new Request("http://localhost/api/marketplace/deals"))
    expect(res.status).toBe(404)
  })

  test("forwards the bearer, keeps no-store, and returns the disclaimer", async () => {
    process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED = "true"
    process.env.MARKETPLACE_ENABLED = "true"
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({
      status: "signed_in",
      userId: "user-1",
      email: "a@metalyzi.co.uk",
      accessToken: "user-access-jwt",
    })
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        deals: [],
        nextCursor: null,
        disclaimer: { status: "pending_legal", text: null },
        methodologyVersion: "2026.12-v1",
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new Request("http://localhost/api/marketplace/deals?strategy=hmo&badge=Fair"))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("no-store")
    const body = await res.json()
    expect(body.disclaimer.status).toBe("pending_legal")
    expect(canViewMarketplace(body.disclaimer.status, false)).toBe(false)
    expect(canViewMarketplace(body.disclaimer.status, true)).toBe(true)
    const [target, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(target).toBe("https://flask.test/v1/marketplace/deals?strategy=hmo&badge=Fair")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer user-access-jwt")
  })
})
