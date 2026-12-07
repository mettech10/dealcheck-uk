import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("@/lib/compliance/session", () => ({
  getComplianceAuth: vi.fn(),
}))

import { GET, POST, engineProxyAllowed } from "@/app/api/engine/[...path]/route"
import { getComplianceAuth } from "@/lib/compliance/session"
import { ENGINE_UNAVAILABLE_MESSAGE } from "@/lib/engine/messages"

const authMock = vi.mocked(getComplianceAuth)

function ctx(path: string[]) {
  return { params: Promise.resolve({ path }) }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("engine BFF allow-list", () => {
  test("forwards only the documented engine routes", () => {
    expect(engineProxyAllowed("POST", ["analyse"])).toBe(true)
    expect(engineProxyAllowed("POST", ["analyse", "batch"])).toBe(true)
    expect(engineProxyAllowed("POST", ["sdlt"])).toBe(true)
    expect(engineProxyAllowed("GET", ["methodology"])).toBe(true)
    expect(engineProxyAllowed("GET", ["analyse"])).toBe(false)
    expect(engineProxyAllowed("POST", ["methodology"])).toBe(false)
    expect(engineProxyAllowed("POST", ["admin"])).toBe(false)
    expect(engineProxyAllowed("POST", ["..", "admin"])).toBe(false)
    expect(engineProxyAllowed("POST", [])).toBe(false)
  })
})

describe("engine BFF proxy", () => {
  const previous = process.env.ANALYZER_API_URL

  afterEach(() => {
    vi.unstubAllGlobals()
    authMock.mockReset()
    if (previous === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = previous
  })

  test("forwards the signed-in bearer and sets no-store", async () => {
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({
      status: "signed_in",
      userId: "user-1",
      email: "a@metalyzi.co.uk",
      accessToken: "user-access-jwt",
    })
    const fetchMock = vi.fn(async () => jsonResponse({ methodologyVersion: "2026.12-v1", results: {}, score: {} }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await POST(
      new Request("http://localhost/api/engine/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: { purchasePrice: 1 } }),
      }),
      ctx(["analyse"]),
    )
    expect(res.headers.get("cache-control")).toContain("no-store")
    expect(res.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://flask.test/v1/engine/analyse")
    const headers = init.headers as Headers
    expect(headers.get("Authorization")).toBe("Bearer user-access-jwt")
    expect(headers.get("X-User-Id")).toBe("user-1")
  })

  test("anonymous callers are proxied without a bearer", async () => {
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({ status: "anon" })
    const fetchMock = vi.fn(async () => jsonResponse({ methodologyVersion: "2026.12-v1", params: {} }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new Request("http://localhost/api/engine/methodology"), ctx(["methodology"]))
    expect(res.status).toBe(200)
    const headers = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Headers
    expect(headers.get("Authorization")).toBeNull()
    expect(res.headers.get("cache-control")).toContain("no-store")
  })

  test("a disallowed path never calls Flask", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const res = await POST(new Request("http://localhost/api/engine/admin", { method: "POST" }), ctx(["admin"]))
    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("upstream 5xx fails closed", async () => {
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({ status: "anon" })
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "boom", message: "stack trace" } }, 502)))
    const res = await POST(
      new Request("http://localhost/api/engine/analyse", { method: "POST", body: "{}" }),
      ctx(["analyse"]),
    )
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE },
    })
    expect(res.headers.get("cache-control")).toContain("no-store")
  })

  test("a network error fails closed", async () => {
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({ status: "anon" })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET")
      }),
    )
    const res = await POST(
      new Request("http://localhost/api/engine/sdlt", { method: "POST", body: "{}" }),
      ctx(["sdlt"]),
    )
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE },
    })
  })
})
