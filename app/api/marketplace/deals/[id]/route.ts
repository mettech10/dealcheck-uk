/**
 * BFF for GET /v1/marketplace/deals/:id. Fail closed. 404 when the flag is off.
 */

import { NextResponse } from "next/server"
import { getComplianceAuth } from "@/lib/compliance/session"
import { isMarketplaceServerEnabled } from "@/lib/marketplace/flag"
import { marketplaceUpstreamUrl, safeMarketplaceId } from "@/lib/marketplace/upstream"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "private, no-store" } as const
const UNAVAILABLE = "Marketplace is unavailable, please try again shortly."

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

type Ctx = { params: Promise<{ id: string }> }

export async function GET(request: Request, ctx: Ctx) {
  if (!isMarketplaceServerEnabled()) {
    return json({ error: { code: "feature_disabled", message: "Marketplace is not available." } }, 404)
  }
  const { id } = await ctx.params
  if (!safeMarketplaceId(id)) {
    return json({ error: { code: "not_found", message: "Deal not found." } }, 404)
  }
  const auth = await getComplianceAuth(request)
  if (auth.status !== "signed_in") {
    return json({ error: { code: "unauthorized", message: "Sign in to view available deals." } }, 401)
  }
  const target = marketplaceUpstreamUrl(`deals/${id}`)
  try {
    const upstream = await fetch(target, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${auth.accessToken}`,
      },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    })
    if (upstream.status >= 500 || (upstream.status >= 300 && upstream.status < 400)) {
      return json({ error: { code: "unavailable", message: UNAVAILABLE } }, 503)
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
      return json({ error: { code: "unavailable", message: UNAVAILABLE } }, upstream.ok ? 503 : upstream.status)
    }
    return json(parsed, upstream.status)
  } catch (err) {
    console.warn("[marketplace] detail failed:", err)
    return json({ error: { code: "unavailable", message: UNAVAILABLE } }, 503)
  }
}
