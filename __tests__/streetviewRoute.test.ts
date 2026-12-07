import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("@/lib/compliance/session", () => ({
  getComplianceAuth: vi.fn(),
}))

import { GET } from "@/app/api/marketplace/streetview/[id]/route"
import { getComplianceAuth } from "@/lib/compliance/session"

const authMock = vi.mocked(getComplianceAuth)
const KEY = "maps-key-should-stay-server-side"

function ctx(id = "deal-1") {
  return { params: Promise.resolve({ id }) }
}

function detail() {
  return new Response(
    JSON.stringify({
      deal: {
        id: "deal-1",
        strategy: "hmo",
        image: { source: "streetview", kind: "streetview", url: null, lat: 53.45, lng: -2.22 },
      },
      disclaimer: { status: "approved", text: null },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  )
}

describe("street view route", () => {
  const pub = process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED
  const server = process.env.MARKETPLACE_ENABLED
  const key = process.env.GOOGLE_MAPS_API_KEY
  const url = process.env.ANALYZER_API_URL

  afterEach(() => {
    vi.unstubAllGlobals()
    authMock.mockReset()
    if (pub === undefined) delete process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED
    else process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED = pub
    if (server === undefined) delete process.env.MARKETPLACE_ENABLED
    else process.env.MARKETPLACE_ENABLED = server
    if (key === undefined) delete process.env.GOOGLE_MAPS_API_KEY
    else process.env.GOOGLE_MAPS_API_KEY = key
    if (url === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = url
  })

  function enable() {
    process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED = "true"
    process.env.MARKETPLACE_ENABLED = "true"
    process.env.GOOGLE_MAPS_API_KEY = KEY
    process.env.ANALYZER_API_URL = "https://flask.test"
    authMock.mockResolvedValue({
      status: "signed_in",
      userId: "user-1",
      email: "admin@metalyzi.co.uk",
      accessToken: "user-access-jwt",
    })
  }

  test("metadata that is not OK redirects to the placeholder and hides the key", async () => {
    enable()
    const fetchMock = vi.fn(async (input: string | URL) => {
      const href = String(input)
      if (href.includes("/v1/marketplace/")) return detail()
      if (href.includes("/metadata")) {
        return new Response(JSON.stringify({ status: "ZERO_RESULTS" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      throw new Error(`unexpected ${href}`)
    })
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new Request("http://localhost/api/marketplace/streetview/deal-1"), ctx())
    expect(res.status).toBe(302)
    expect(res.headers.get("location")).toBe("http://localhost/marketplace/placeholder-hmo.svg")
    const raw = `${res.headers.get("location") ?? ""}\n${await res.text()}`
    expect(raw).not.toContain(KEY)
    expect(raw).not.toContain("maps.googleapis.com")
  })

  test("an OK metadata response streams the image without the key", async () => {
    enable()
    const fetchMock = vi.fn(async (input: string | URL) => {
      const href = String(input)
      if (href.includes("/v1/marketplace/")) return detail()
      if (href.includes("/metadata")) {
        return new Response(JSON.stringify({ status: "OK" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      return new Response("jpeg-bytes", { status: 200, headers: { "Content-Type": "image/jpeg" } })
    })
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new Request("http://localhost/api/marketplace/streetview/deal-1"), ctx())
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("image/jpeg")
    expect(res.headers.get("cache-control")).toBe("private, max-age=3600")
    const body = await res.text()
    expect(body).toBe("jpeg-bytes")
    expect(body).not.toContain(KEY)
    expect(JSON.stringify([...res.headers.entries()])).not.toContain(KEY)
  })

  test("lat and lng on the request are the Street View location", async () => {
    enable()
    const fetchMock = vi.fn(async (input: string | URL) => {
      const href = String(input)
      if (href.includes("/metadata")) {
        return new Response(JSON.stringify({ status: "ZERO_RESULTS" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      throw new Error(`unexpected ${href}`)
    })
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(
      new Request("http://localhost/api/marketplace/streetview/deal-1?lat=51.5&lng=-0.12&strategy=btl"),
      ctx(),
    )
    expect(res.status).toBe(302)
    expect(res.headers.get("location")).toBe("http://localhost/marketplace/placeholder-btl.svg")
    const metadata = String((fetchMock.mock.calls[0] as unknown as [string])[0])
    expect(metadata).toContain("location=51.5%2C-0.12")
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/v1/marketplace/"))).toBe(false)
    expect(metadata).toContain(KEY)
    expect(res.headers.get("location")).not.toContain(KEY)
  })
})
