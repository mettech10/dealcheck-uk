/**
 * Single entry point for deal numbers.
 *
 * `local` wraps calculateAll + scoreDeal and reports methodologyVersion
 * "local-legacy". `flask` posts to /v1/engine (directly on the server,
 * via the Next BFF in the browser). A Flask failure throws. It never
 * falls back to the local engine.
 */

import { fetchCalculation } from "@/lib/calculation-fetch"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { calculateAll } from "@/lib/calculations"
import { scoreDeal, type ScoreResult } from "@/lib/dealScoring"
import type { BackendResults, CalculationResults, PropertyFormData } from "@/lib/types"
import { engineSource } from "./flag"
import { ENGINE_UNAVAILABLE_MESSAGE, LOCAL_METHODOLOGY_VERSION, METHODOLOGY_VERSION } from "./messages"
import type {
  EngineAnalysis,
  EngineAnalyseResponse,
  EngineBatchRequestItem,
  EngineBatchResult,
  EngineErrorBody,
  MethodologyResponse,
} from "./types"
import { engineUpstreamUrl } from "./upstream"

export class EngineUnavailableError extends Error {
  readonly status: number
  constructor(message = ENGINE_UNAVAILABLE_MESSAGE, status = 503) {
    super(message)
    this.name = "EngineUnavailableError"
    this.status = status
  }
}

export interface EngineCallOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  /** Override the Flask origin. Tests pass this. The browser ignores it and uses the BFF. */
  baseUrl?: string
  authorization?: string | null
  env?: Record<string, string | undefined>
}

const BATCH_LIMIT = 10

export function scoreLocal(
  data: PropertyFormData,
  results: CalculationResults,
  backend?: BackendResults,
): ScoreResult {
  return scoreDeal(buildScoringInput(data, results, backend))
}

export function analyseLocal(
  input: PropertyFormData,
  backend?: BackendResults,
): EngineAnalysis {
  const results = calculateAll(input)
  return {
    results,
    score: scoreLocal(input, results, backend),
    methodologyVersion: LOCAL_METHODOLOGY_VERSION,
    source: "local",
  }
}

function isAbort(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  return err instanceof Error && err.name === "AbortError"
}

function errorMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const row = body as Record<string, unknown>
  const nested = row.error
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const message = (nested as Record<string, unknown>).message
    if (typeof message === "string" && message.trim()) return message
  }
  if (typeof row.message === "string" && row.message.trim()) return row.message
  return null
}

function errorBody(body: unknown, status: number): EngineErrorBody {
  if (body && typeof body === "object") {
    const nested = (body as Record<string, unknown>).error
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const row = nested as Record<string, unknown>
      if (typeof row.code === "string" && typeof row.message === "string") {
        return { code: row.code, message: row.message }
      }
    }
  }
  return { code: status >= 500 ? "unavailable" : "request_failed", message: errorMessage(body) ?? ENGINE_UNAVAILABLE_MESSAGE }
}

export function normaliseFlaskAnalysis(body: unknown): EngineAnalysis {
  if (!body || typeof body !== "object") throw new EngineUnavailableError()
  const row = body as Partial<EngineAnalyseResponse>
  if (!row.results || !row.score || typeof row.score.total !== "number" || !row.score.label) {
    throw new EngineUnavailableError()
  }
  return {
    results: row.results,
    score: row.score,
    checks: row.checks,
    assumptions: row.assumptions,
    flags: row.flags,
    methodologyVersion: row.methodologyVersion || METHODOLOGY_VERSION,
    source: "flask",
  }
}

function requestUrl(path: string, opts: EngineCallOptions): string {
  // Browser always uses the same-origin BFF so the session cookie stays first-party.
  if (typeof window !== "undefined" && !opts.baseUrl) return `/api/engine/${path}`
  if (opts.baseUrl) return `${opts.baseUrl.replace(/\/$/, "")}/v1/engine/${path}`
  return engineUpstreamUrl(path, opts.env)
}

async function callEngine(
  path: string,
  method: "GET" | "POST",
  body: unknown,
  opts: EngineCallOptions,
): Promise<unknown> {
  const signal = opts.signal ?? AbortSignal.timeout(30_000)
  const headers: Record<string, string> = { Accept: "application/json" }
  if (method !== "GET") headers["Content-Type"] = "application/json"
  if (opts.authorization) headers.Authorization = opts.authorization
  const url = requestUrl(path, opts)
  let response: Response
  try {
    response = await fetchCalculation(
      url,
      {
        method,
        headers,
        body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
        signal,
        credentials: url.startsWith("/") ? "same-origin" : "omit",
      },
      opts.fetchImpl ?? fetch,
    )
  } catch (err) {
    if (isAbort(err, signal)) throw err
    throw new EngineUnavailableError()
  }
  if (response.status >= 500) throw new EngineUnavailableError(ENGINE_UNAVAILABLE_MESSAGE, response.status)
  let parsed: unknown = null
  const text = await response.text()
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }
  if (!response.ok) {
    throw new EngineUnavailableError(errorMessage(parsed) ?? ENGINE_UNAVAILABLE_MESSAGE, response.status)
  }
  if (parsed == null) throw new EngineUnavailableError()
  return parsed
}

export async function analyseDeal(
  input: PropertyFormData,
  backend?: BackendResults,
  opts: EngineCallOptions = {},
): Promise<EngineAnalysis> {
  if (engineSource(opts.env) !== "flask") return analyseLocal(input, backend)
  const payload: { input: PropertyFormData; backend?: BackendResults } = { input }
  if (backend) payload.backend = backend
  const parsed = await callEngine("analyse", "POST", payload, opts)
  return normaliseFlaskAnalysis(parsed)
}

export async function analyseBatch(
  items: EngineBatchRequestItem[],
  opts: EngineCallOptions = {},
): Promise<EngineBatchResult[]> {
  if (engineSource(opts.env) !== "flask") {
    return items.map((item) => {
      try {
        return { id: item.id, ok: true as const, data: analyseLocal(item.input, item.backend as BackendResults | undefined) }
      } catch (err) {
        return {
          id: item.id,
          ok: false as const,
          error: {
            code: "invalid_input",
            message: err instanceof Error ? err.message : "Could not analyse this deal.",
          },
        }
      }
    })
  }

  const out: EngineBatchResult[] = []
  for (let i = 0; i < items.length; i += BATCH_LIMIT) {
    const chunk = items.slice(i, i + BATCH_LIMIT)
    const parsed = await callEngine("analyse/batch", "POST", { items: chunk }, opts)
    const rows = parsed && typeof parsed === "object" ? (parsed as { items?: unknown }).items : null
    if (!Array.isArray(rows)) throw new EngineUnavailableError()
    for (const row of rows) {
      if (!row || typeof row !== "object") continue
      const item = row as { id?: unknown; ok?: unknown; data?: unknown; error?: unknown }
      const id = typeof item.id === "string" ? item.id : ""
      if (item.ok === true && item.data) {
        try {
          out.push({ id, ok: true, data: normaliseFlaskAnalysis(item.data) })
        } catch (err) {
          out.push({
            id,
            ok: false,
            error: { code: "unavailable", message: err instanceof Error ? err.message : ENGINE_UNAVAILABLE_MESSAGE },
          })
        }
      } else {
        out.push({ id, ok: false, error: errorBody(item.error ? { error: item.error } : item, 422) })
      }
    }
  }
  return out
}

export async function getMethodology(opts: EngineCallOptions = {}): Promise<MethodologyResponse> {
  if (engineSource(opts.env) !== "flask") {
    return { methodologyVersion: LOCAL_METHODOLOGY_VERSION, params: null }
  }
  const parsed = await callEngine("methodology", "GET", undefined, opts)
  if (!parsed || typeof parsed !== "object") throw new EngineUnavailableError()
  const row = parsed as Partial<MethodologyResponse>
  return {
    methodologyVersion: row.methodologyVersion || METHODOLOGY_VERSION,
    params: row.params ?? null,
  }
}
