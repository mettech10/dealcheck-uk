import { describe, expect, test, vi } from "vitest"
import { BaseAgent } from "@/lib/agents/BaseAgent"
import { getMemory, setMemoryClientForTests, upsertMemory, type MemoryClient } from "@/lib/memory/store"

function fakeClient(initial: unknown[] = []) {
  const upserts: Array<{ table: string; rows: unknown; options?: { onConflict?: string } }> = []
  const filters: Array<Record<string, string>> = []
  let rows = initial
  let failRead: string | null = null
  const client = {
    from(table: string) {
      const eq: Record<string, string> = { table }
      const builder = {
        select() {
          return builder
        },
        eq(column: string, value: string) {
          eq[column] = value
          return builder
        },
        upsert(payload: unknown, options?: { onConflict?: string }) {
          upserts.push({ table, rows: payload, options })
          return Promise.resolve({ error: null })
        },
        then(resolve: (value: { data: unknown; error: { message: string } | null }) => void) {
          filters.push(eq)
          resolve(failRead ? { data: null, error: { message: failRead } } : { data: rows, error: null })
        },
      }
      return builder
    },
  }
  return {
    client: client as unknown as MemoryClient,
    upserts,
    filters,
    setRows(next: unknown[]) {
      rows = next
    },
    setFailRead(message: string) {
      failRead = message
    },
  }
}

describe("memory store", () => {
  test("upserts on the unique key and stamps methodology", async () => {
    const fake = fakeClient()
    await upsertMemory(
      [
        {
          scope: "platform",
          subject_id: "M14",
          kind: "market_price",
          key: "median",
          content: { median: 180000 },
          summary: "M14 median sold price £180,000.",
          source: "agent:MarketPriceAgent",
          confidence: 0.8,
        },
      ],
      fake.client,
    )
    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0]?.table).toBe("memory_items")
    expect(fake.upserts[0]?.options).toEqual({ onConflict: "scope,subject_id,kind,key" })
    const row = (fake.upserts[0]?.rows as Array<Record<string, unknown>>)[0]
    expect(row).toMatchObject({
      scope: "platform",
      subject_id: "M14",
      kind: "market_price",
      key: "median",
      source: "agent:MarketPriceAgent",
      methodology_version: "2026.12-v1",
    })
  })

  test("reads by scope, subject and kind", async () => {
    const fake = fakeClient([{ scope: "user", subject_id: "u1", kind: "profile", key: "investor", content: { total_analyses: 4 } }])
    const rows = await getMemory({ scope: "user", subjectId: "u1", kind: "profile", userId: "u1" }, fake.client)
    expect(rows).toHaveLength(1)
    expect(fake.filters[0]).toMatchObject({ scope: "user", subject_id: "u1", kind: "profile", user_id: "u1" })
  })

  test("a failed read returns an empty list", async () => {
    const fake = fakeClient()
    fake.setFailRead("relation memory_items does not exist")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await expect(getMemory({ scope: "platform", subjectId: "global" }, fake.client)).resolves.toEqual([])
    warn.mockRestore()
  })

  test("a thrown client does not escape", async () => {
    const client = {
      from() {
        throw new Error("no service role")
      },
    } as unknown as MemoryClient
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await expect(
      upsertMemory(
        [{ scope: "platform", subject_id: "global", kind: "benchmark", key: "x", source: "agent:Test" }],
        client,
      ),
    ).resolves.toBeUndefined()
    warn.mockRestore()
  })
})

class ProbeAgent extends BaseAgent {
  constructor() {
    super("ProbeAgent", "0 0 * * *")
  }
  async execute() {
    return { itemsProcessed: 0, insights: [] }
  }
  async note() {
    await this.remember([
      {
        scope: "platform",
        subject_id: "global",
        kind: "benchmark",
        key: "negative_feedback_30d",
        content: { count: 2 },
        summary: "2 negative ratings in the last 30 days.",
      },
    ])
  }
}

describe("agent remember", () => {
  test("stamps source with the agent class name", async () => {
    const fake = fakeClient()
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    setMemoryClientForTests(() => fake.client)
    const agent = new ProbeAgent()
    await agent.note()
    const row = (fake.upserts[0]?.rows as Array<Record<string, unknown>>)[0]
    expect(row.source).toBe("agent:ProbeAgent")
    expect(row.kind).toBe("benchmark")
    expect(row.key).toBe("negative_feedback_30d")
    expect(row.methodology_version).toBe("2026.12-v1")
    setMemoryClientForTests()
    warn.mockRestore()
  })
})
