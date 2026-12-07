/**
 * BFF proxy for the Deal Advisor.
 *
 * Forwards a fixed set of `/api/advisor/*` paths to Flask `/v1/advisor/*`
 * with the signed-in user's Supabase access token. Flask is the only
 * advisor store and the only place a model is called. This route does
 * not read or write advisor rows and does not call an LLM.
 *
 * Fail closed: if Flask cannot be reached, or returns 5xx, the client
 * gets a friendly "Advisor unavailable" payload.
 */

import { NextResponse } from "next/server"
import { getComplianceAuth, type ComplianceAuth } from "@/lib/compliance/session"
import {
  ADVISOR_RATE_LIMIT_MESSAGE,
  ADVISOR_UNAVAILABLE_MESSAGE,
  ADVISOR_UPGRADE_HREF,
  safeUpgradeHref,
} from "@/lib/advisor/copy"
import { ADVISOR_FLAG, isAdvisorEnabled } from "@/lib/advisor/flag"
import { isAdvisorRateLimit, messageFromBody } from "@/lib/advisor/parse"
import { advisorUpstreamUrl } from "@/lib/advisor/upstream"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const NO_STORE = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Metalyzi-Advisor-Canonical": "flask",
} as const

const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,80}$/

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

function unavailable() {
  return json(
    { error: "advisor_unavailable", message: ADVISOR_UNAVAILABLE_MESSAGE },
    503,
  )
}

/** Only the documented Advisor routes are forwarded. */
export function advisorProxyAllowed(method: string, path: string[]): boolean {
  if (
    path.length === 0 ||
    path.some((segment) => !segment || segment === "." || segment === ".." || /[\\/]/.test(segment))
  ) {
    return false
  }
  if (path.length === 1 && path[0] === "chat" && method === "POST") return true
  if (path.length === 1 && path[0] === "review" && method === "POST") return true
  if (path.length === 1 && path[0] === "conversations" && method === "GET") return true
  if (
    path.length === 2 &&
    path[0] === "conversations" &&
    method === "GET" &&
    CONVERSATION_ID.test(path[1])
  ) {
    return true
  }
  return false
}

function authHeaders(auth: Extract<ComplianceAuth, { status: "signed_in" }>): Headers {
  const headers = new Headers()
  headers.set("Authorization", `Bearer ${auth.accessToken}`)
  headers.set("Accept", "application/json")
  headers.set("X-User-Id", auth.userId)
  if (auth.email) headers.set("X-User-Email", auth.email)
  return headers
}

async function proxy(request: Request, path: string[]): Promise<NextResponse> {
  if (!isAdvisorEnabled()) {
    return json({ error: "Feature disabled", flag: ADVISOR_FLAG }, 404)
  }

  const method = request.method.toUpperCase()
  if (!advisorProxyAllowed(method, path)) {
    return json({ error: "Not found" }, 404)
  }

  let auth = await getComplianceAuth(request)
  if (auth.status === "anon") {
    return json({ error: "Unauthorized" }, 401)
  }
  if (auth.status === "token_missing") {
    return json(
      {
        error: "missing_access_token",
        message:
          "You are signed in, but a valid session token was not available to call the Advisor. Sign out and back in, then retry.",
      },
      401,
    )
  }

  const incoming = new URL(request.url)
  const target = advisorUpstreamUrl(`${path.join("/")}${incoming.search}`)

  let body: string | undefined
  if (method !== "GET" && method !== "HEAD") {
    body = await request.text()
  }

  const forward = async (signed: Extract<ComplianceAuth, { status: "signed_in" }>) => {
    const headers = authHeaders(signed)
    if (body) headers.set("Content-Type", "application/json")
    return fetch(target, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
    })
  }

  let upstream: Response
  try {
    upstream = await forward(auth)
    if (upstream.status === 401) {
      const retried = await getComplianceAuth(request, { forceRefresh: true })
      if (retried.status === "signed_in") {
        auth = retried
        upstream = await forward(retried)
      }
    }
  } catch (err) {
    console.warn("[advisor] flask proxy failed:", err)
    return unavailable()
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    console.warn("[advisor] flask redirected; refusing to follow with the user token")
    return unavailable()
  }

  const contentType = upstream.headers.get("content-type") || ""
  if (upstream.ok && contentType.includes("text/event-stream") && upstream.body) {
    const headers = new Headers(NO_STORE)
    headers.set("Content-Type", "text/event-stream; charset=utf-8")
    headers.set("Cache-Control", "no-cache, no-transform")
    headers.set("X-Accel-Buffering", "no")
    return new NextResponse(upstream.body, { status: 200, headers })
  }

  let parsed: unknown = null
  const text = await upstream.text()
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }

  if (isAdvisorRateLimit(upstream.status, parsed)) {
    const row =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {}
    return json(
      {
        ...row,
        error: "rate_limited",
        message: messageFromBody(parsed) ?? ADVISOR_RATE_LIMIT_MESSAGE,
        upgrade_href: safeUpgradeHref(row.upgrade_href ?? ADVISOR_UPGRADE_HREF),
      },
      429,
    )
  }

  if (upstream.status >= 500) {
    console.warn("[advisor] flask status", upstream.status)
    const code = upstream.status === 503 ? "storage_unavailable" : "advisor_unavailable"
    const row =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {}
    const error =
      row.error === "storage_unavailable" || row.error === "advisor_unavailable" ? row.error : code
    return json({ error, message: ADVISOR_UNAVAILABLE_MESSAGE }, upstream.status === 503 ? 503 : 502)
  }

  if (parsed == null) {
    if (upstream.ok) return unavailable()
    return json({ error: "Advisor request failed", message: "Advisor request failed." }, upstream.status || 502)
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
