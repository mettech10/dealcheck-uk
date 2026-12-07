import { afterEach, describe, expect, test, vi } from "vitest"
import { MarketplacePublishAgent } from "@/lib/agents/MarketplacePublishAgent"
import { agents } from "@/lib/agents/orchestrator"
import { AGENT_REGISTRY } from "@/lib/agents/registry"

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("MarketplacePublishAgent", () => {
  const prevEnabled = process.env.MARKETPLACE_ENABLED
  const prevSecret = process.env.INTERNAL_CRON_SECRET
  const prevUrl = process.env.ANALYZER_API_URL

  afterEach(() => {
    vi.unstubAllGlobals()
    if (prevEnabled === undefined) delete process.env.MARKETPLACE_ENABLED
    else process.env.MARKETPLACE_ENABLED = prevEnabled
    if (prevSecret === undefined) delete process.env.INTERNAL_CRON_SECRET
    else process.env.INTERNAL_CRON_SECRET = prevSecret
    if (prevUrl === undefined) delete process.env.ANALYZER_API_URL
    else process.env.ANALYZER_API_URL = prevUrl
  })

  test("is registered with the daily 06:00 schedule", () => {
    expect(agents["marketplace-publish"]).toBeInstanceOf(MarketplacePublishAgent)
    expect(agents["marketplace-publish"].schedule).toBe("0 6 * * *")
    expect(AGENT_REGISTRY.find((agent) => agent.slug === "marketplace-publish")).toEqual({
      slug: "marketplace-publish",
      name: "MarketplacePublishAgent",
      schedule: "0 6 * * *",
    })
  })

  test("does not call Flask when the marketplace flag is off", async () => {
    delete process.env.MARKETPLACE_ENABLED
    const fetchImpl = vi.fn()
    vi.stubGlobal("fetch", fetchImpl)
    const result = await new MarketplacePublishAgent().execute()
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(result.error).toBeUndefined()
    expect(result.insights.join(" ")).toMatch(/marketplace disabled/)
  })

  test("records skipped when the cron secret is unset", async () => {
    process.env.MARKETPLACE_ENABLED = "true"
    delete process.env.INTERNAL_CRON_SECRET
    const fetchImpl = vi.fn()
    vi.stubGlobal("fetch", fetchImpl)
    const result = await new MarketplacePublishAgent().execute()
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(result.error).toBe("skipped: backend unavailable")
    expect(result.insights).toContain("skipped: backend unavailable")
  })

  test("records skipped when Flask cannot be reached", async () => {
    process.env.MARKETPLACE_ENABLED = "true"
    process.env.INTERNAL_CRON_SECRET = "internal"
    process.env.ANALYZER_API_URL = "https://flask.test"
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET")
      }),
    )
    const result = await new MarketplacePublishAgent().execute()
    expect(result.error).toBe("skipped: backend unavailable")
    expect(result.itemsProcessed).toBe(0)
  })

  test("posts the cron secret and reports the publish counts", async () => {
    process.env.MARKETPLACE_ENABLED = "true"
    process.env.INTERNAL_CRON_SECRET = "internal"
    process.env.ANALYZER_API_URL = "https://flask.test"
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ considered: 4, published: 2, held: 1, expired: 0, methodologyVersion: "2026.12-v1" }),
    )
    vi.stubGlobal("fetch", fetchImpl)
    const result = await new MarketplacePublishAgent().execute()
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://flask.test/v1/internal/marketplace/publish")
    expect((init.headers as Record<string, string>)["X-Cron-Secret"]).toBe("internal")
    expect(result.itemsProcessed).toBe(2)
    expect(result.error).toBeUndefined()
    expect(result.insights[0]).toMatch(/published 2/)
  })
})
