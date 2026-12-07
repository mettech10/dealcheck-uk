import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("@/lib/agents/orchestrator", () => ({
  runDueAgents: vi.fn(async () => ({ ran: [], skipped: [] })),
  runAgent: vi.fn(async () => ({ itemsProcessed: 1, insights: ["ok"] })),
  agents: { "market-price": { name: "MarketPriceAgent" } },
}))

vi.mock("@/lib/article4-update", () => ({
  runArticle4Update: vi.fn(async () => ({ errors: [], councilsChecked: 0 })),
}))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({})),
}))

vi.mock("@/lib/compliance/reminderCron", () => ({
  runComplianceReminderDispatch: vi.fn(async () => ({ status: 200, body: { ok: true } })),
}))

import { GET as agentsCron } from "@/app/api/cron/agents/route"
import { GET as article4Cron } from "@/app/api/cron/article4-update/route"
import { GET as complianceCron } from "@/app/api/cron/compliance-reminders/route"
import { GET as agentByName } from "@/app/api/agents/[agentName]/route"

const SECRET = "cron-test-secret"

const routes: Array<{
  name: string
  call: (req: Request) => Promise<Response>
}> = [
  { name: "/api/cron/agents", call: (req) => agentsCron(req) },
  { name: "/api/cron/article4-update", call: (req) => article4Cron(req) },
  { name: "/api/cron/compliance-reminders", call: (req) => complianceCron(req) },
  {
    name: "/api/agents/market-price",
    call: (req) => agentByName(req, { params: Promise.resolve({ agentName: "market-price" }) }),
  },
]

function request(authorization?: string): Request {
  const headers = new Headers()
  if (authorization !== undefined) headers.set("authorization", authorization)
  return new Request("http://localhost/cron", { headers })
}

describe("cron routes fail closed", () => {
  const previous = process.env.CRON_SECRET

  afterEach(() => {
    if (previous === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = previous
  })

  test.each(routes)("$name returns 503 when CRON_SECRET is unset", async ({ call }) => {
    delete process.env.CRON_SECRET
    const res = await call(request(`Bearer ${SECRET}`))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: "cron_unconfigured" })
  })

  test.each(routes)("$name returns 401 for a wrong secret", async ({ call }) => {
    process.env.CRON_SECRET = SECRET
    const res = await call(request("Bearer not-the-secret"))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: "unauthorized" })
  })

  test.each(routes)("$name returns 401 when the bearer is missing", async ({ call }) => {
    process.env.CRON_SECRET = SECRET
    const res = await call(request())
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: "unauthorized" })
  })

  test.each(routes)("$name accepts the right secret", async ({ call }) => {
    process.env.CRON_SECRET = SECRET
    const res = await call(request(`Bearer ${SECRET}`))
    expect(res.status).toBeGreaterThanOrEqual(200)
    expect(res.status).toBeLessThan(300)
    const body = await res.json()
    expect(body.error).not.toBe("unauthorized")
    expect(body.error).not.toBe("cron_unconfigured")
  })
})
