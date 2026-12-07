/**
 * BFF for Flask `/v1/engine/*`.
 *
 * Allow-list: analyse, analyse/batch, sdlt, methodology.
 * Forwards the signed-in user's Supabase access token when one is
 * present. Anonymous calls are allowed (Flask rate-limits them).
 * Network errors and upstream 5xx fail closed — this route never
 * calculates a deal itself.
 */

import { NextResponse } from "next/server"
import { fetchCalculation } from "@/lib/calculation-fetch"
import { getComplianceAuth, type ComplianceAuth } from "@/lib/compliance/session"
import { ENGINE_UNAVAILABLE_MESSAGE } from "@/lib/engine/messages"
import { engineUpstreamUrl } from "@/lib/engine/upstream"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const NO_STORE = { "Cache-Control": "private, no-store" } as const

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

function unavailable() {
  return json({ error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE } }, 503)
}

function safeSegment(segment: string): boolean {
  return Boolean(segment) && segment !== "." && segment !== ".." && !/[\\/]/.test(segment)
}

/** Only the documented engine routes are forwarded. */
export function engineProxyAllowed(method: string, path: string[]): boolean {
  if (path.length === 0 || path.some((segment) => !safeSegment(segment))) return false
  if (path.length === 1 && path[0] === "analyse" && method === "POST") return true
  if (path.length === 2 && path[0] === "analyse" && path[1] === "batch" && method === "POST") return true
  if (path.length === 1 && path[0] === "sdlt" && method === "POST") return true
  if (path.length === 1 && path[0] === "methodology" && method === "GET") return true
  return false
}

function forwardHeaders(auth: ComplianceAuth): Headers {
  const headers = new Headers()
  headers.set("Accept", "application/json")
  if (auth.status === "signed_in") {
    headers.set("Authorization", `Bearer ${auth.accessToken}`)
    headers.set("X-User-Id", auth.userId)
    if (auth.email) headers.set("X-User-Email", auth.email)
  }
  return headers
}

async function proxy(request: Request, path: string[]): Promise<NextResponse> {
  const method = request.method.toUpperCase()
  if (!engineProxyAllowed(method, path)) {
    return json({ error: { code: "not_found", message: "Not found" } }, 404)
  }

  let auth: ComplianceAuth
  try {
    auth = await getComplianceAuth(request)
  } catch (err) {
    console.warn("[engine] auth lookup failed:", err)
    return unavailable()
  }

  const incoming = new URL(request.url)
  const target = engineUpstreamUrl(`${path.join("/")}${incoming.search}`)
  let body: string | undefined
  if (method !== "GET" && method !== "HEAD") body = await request.text()

  const signal = AbortSignal.timeout(30_000)
  const send = (signed: ComplianceAuth) => {
    const headers = forwardHeaders(signed)
    if (body) headers.set("Content-Type", "application/json")
    return fetchCalculation(target, { method, headers, body, signal, cache: "no-store", redirect: "manual" })
  }

  let upstream: Response
  try {
    upstream = await send(auth)
    if (upstream.status === 401 && auth.status === "signed_in") {
      const retried = await getComplianceAuth(request, { forceRefresh: true })
      if (retried.status === "signed_in") {
        auth = retried
        upstream = await send(retried)
      }
    }
  } catch (err) {
    console.warn("[engine] flask proxy failed:", err)
    return unavailable()
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    console.warn("[engine] flask redirected; refusing to follow")
    return unavailable()
  }

  if (upstream.status >= 500) {
    console.warn("[engine] flask status", upstream.status)
    return unavailable()
  }

  const text = await upstream.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }
  if (parsed == null) {
    if (upstream.ok) return unavailable()
    return json(
      { error: { code: "request_failed", message: "Analysis request failed." } },
      upstream.status || 502,
    )
  }
  return json(parsed, upstream.status)
}

type Ctx = { params: Promise<{ path?: string[] }> }

export async function GET(request: Request, ctx: Ctx) {
  const { path = [] } = await ctx.params
  return proxy(request, path)
}

export async function POST(request: Request, ctx: Ctx) {
  const { path = [] } = await ctx.params
  return proxy(request, path)
}
