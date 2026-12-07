import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"
import { EngineChecksPanel } from "@/components/analyse/engine-checks"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal } from "@/lib/dealScoring"
import { analyseBatch, analyseDeal, getMethodology, normaliseFlaskAnalysis } from "@/lib/engine/client"
import { engineSource } from "@/lib/engine/flag"
import { ENGINE_UNAVAILABLE_MESSAGE } from "@/lib/engine/messages"
import type { EngineAnalysis } from "@/lib/engine/types"
import type { PropertyFormData } from "@/lib/types"

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/engine-analyse.v1.json"), "utf8"),
) as EngineAnalysis & { engineVersion: string; checks: NonNullable<EngineAnalysis["checks"]> }

function makeBTL(overrides: Partial<PropertyFormData> = {}): PropertyFormData {
  return {
    address: "Test Property",
    postcode: "M14 5AA",
    purchasePrice: 200000,
    propertyType: "house",
    investmentType: "btl",
    bedrooms: 3,
    condition: "good",
    buyerType: "additional",
    refurbishmentBudget: 0,
    legalFees: 1500,
    surveyCosts: 500,
    purchaseType: "mortgage",
    depositPercentage: 25,
    interestRate: 5,
    mortgageTerm: 25,
    mortgageType: "interest-only",
    monthlyRent: 950,
    voidWeeks: 2,
    managementFeePercent: 10,
    insurance: 300,
    maintenance: 0,
    maintenancePercent: 10,
    groundRent: 0,
    bills: 150,
    annualRentIncrease: 3,
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

describe("engine source flag", () => {
  const previous = process.env.NEXT_PUBLIC_ENGINE_SOURCE
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    else process.env.NEXT_PUBLIC_ENGINE_SOURCE = previous
  })

  test("only the exact value flask selects the remote engine", () => {
    expect(engineSource({})).toBe("local")
    expect(engineSource({ NEXT_PUBLIC_ENGINE_SOURCE: "local" })).toBe("local")
    expect(engineSource({ NEXT_PUBLIC_ENGINE_SOURCE: "FLASK" })).toBe("local")
    expect(engineSource({ NEXT_PUBLIC_ENGINE_SOURCE: "" })).toBe("local")
    expect(engineSource({ NEXT_PUBLIC_ENGINE_SOURCE: "flask" })).toBe("flask")
    expect(engineSource({ NEXT_PUBLIC_ENGINE_SOURCE: " flask " })).toBe("flask")
  })
})

describe("local engine parity", () => {
  const previous = process.env.NEXT_PUBLIC_ENGINE_SOURCE
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    else process.env.NEXT_PUBLIC_ENGINE_SOURCE = previous
  })

  test("matches calculateAll and scoreDeal and does not call the network", async () => {
    delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    const fetchImpl = vi.fn()
    const input = makeBTL()
    const analysis = await analyseDeal(input, undefined, { fetchImpl: fetchImpl as unknown as typeof fetch })
    const results = calculateAll(input)
    expect(analysis.source).toBe("local")
    expect(analysis.methodologyVersion).toBe("local-legacy")
    expect(analysis.checks).toBeUndefined()
    expect(analysis.results).toEqual(results)
    expect(analysis.score).toEqual(scoreDeal(buildScoringInput(input, results, undefined)))
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  test("batch in local mode is one local analysis per item", async () => {
    delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    const input = makeBTL()
    const rows = await analyseBatch([{ id: "a", input }, { id: "b", input: makeBTL({ monthlyRent: 1100 }) }])
    expect(rows.map((row) => row.id)).toEqual(["a", "b"])
    expect(rows.every((row) => row.ok && row.data?.source === "local")).toBe(true)
    expect(rows[0]?.data?.results).toEqual(calculateAll(input))
  })
})

describe("flask engine client", () => {
  const previous = process.env.NEXT_PUBLIC_ENGINE_SOURCE
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ENGINE_SOURCE
    else process.env.NEXT_PUBLIC_ENGINE_SOURCE = previous
  })

  test("maps the recorded contract fixture and does not recalculate locally", async () => {
    process.env.NEXT_PUBLIC_ENGINE_SOURCE = "flask"
    const fetchImpl = vi.fn(async () => jsonResponse(fixture))
    const input = makeBTL({ purchasePrice: 120000, investmentType: "hmo", monthlyRent: 2250 })
    const analysis = await analyseDeal(input, undefined, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: "https://flask.test",
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://flask.test/v1/engine/analyse")
    expect(JSON.parse(String(init.body)).input.purchasePrice).toBe(120000)
    expect(analysis.source).toBe("flask")
    expect(analysis.methodologyVersion).toBe("2026.12-v1")
    expect(analysis.results.monthlyCashFlow).toBe(862.5)
    expect(analysis.results.cashOnCashReturn).toBe(15.92)
    expect(analysis.results.sdltAmount).toBe(6000)
    expect(analysis.results.totalCapitalRequired).toBe(65000)
    expect(analysis.score).toEqual(fixture.score)
    expect(analysis.checks?.cashRoi).toEqual({
      value: 15.92,
      target: 20,
      pass: false,
      basis: "annual_cashflow_over_money_in",
    })
    expect(analysis.checks?.hmoTrafficLights).toMatchObject({
      noi: 1237.5,
      noiMarginPct: 55,
      noiMargin: "green",
      netYieldPct: 12.38,
      netYield: "green",
      cashOnCashPct: 15.92,
      cashOnCash: "green",
    })
    expect(analysis.checks?.sdlt).toMatchObject({ amount: 6000, needsAdviserCheck: false })
    expect(analysis.results).not.toEqual(calculateAll(input))
  })

  test("fails closed on HTTP 5xx with no local result", async () => {
    process.env.NEXT_PUBLIC_ENGINE_SOURCE = "flask"
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { code: "boom", message: "nope" } }, 503))
    await expect(
      analyseDeal(makeBTL(), undefined, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        baseUrl: "https://flask.test",
      }),
    ).rejects.toThrow(ENGINE_UNAVAILABLE_MESSAGE)
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(0)
  })

  test("fails closed on a network error with no local result", async () => {
    process.env.NEXT_PUBLIC_ENGINE_SOURCE = "flask"
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNRESET")
    })
    await expect(
      analyseDeal(makeBTL(), undefined, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        baseUrl: "https://flask.test",
      }),
    ).rejects.toThrow(ENGINE_UNAVAILABLE_MESSAGE)
  })

  test("getMethodology reads the flask payload", async () => {
    process.env.NEXT_PUBLIC_ENGINE_SOURCE = "flask"
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ methodologyVersion: "2026.12-v1", params: { cashRoiTarget: 20 } }),
    )
    const methodology = await getMethodology({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: "https://flask.test",
    })
    expect(methodology).toEqual({ methodologyVersion: "2026.12-v1", params: { cashRoiTarget: 20 } })
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe("https://flask.test/v1/engine/methodology")
  })

  test("a malformed flask body is a failure, not a local analysis", () => {
    expect(() => normaliseFlaskAnalysis({ methodologyVersion: "2026.12-v1" })).toThrow(ENGINE_UNAVAILABLE_MESSAGE)
  })
})

describe("engine checks panel", () => {
  test("renders the fixture with methodology, assumptions and the cash ROI miss", () => {
    const analysis = normaliseFlaskAnalysis(fixture)
    const html = renderToStaticMarkup(React.createElement(EngineChecksPanel, { analysis }))
    expect(html).toContain("Methodology 2026.12-v1")
    expect(html).toContain("Assumptions used")
    expect(html).toContain("15.92%")
    expect(html).toContain("Does not meet target")
    expect(html).toContain("55.0%")
    expect(html).toContain("12.38%")
    expect(html).not.toContain("Needs adviser check")
    expect(html).toContain("£6,000.00")
  })
})
