/**
 * Street View image for a marketplace card.
 *
 * Uses lat/lng from the card URL when the deal payload included them.
 * Otherwise looks them up on the Flask deal. Calls the metadata endpoint
 * and streams the static image only when that status is OK. The API key
 * stays on the server. Anything else redirects to the branded placeholder.
 * The bytes are not written to disk or the database.
 */

import { NextResponse } from "next/server"
import { getComplianceAuth } from "@/lib/compliance/session"
import { placeholderForStrategy } from "@/lib/marketplace/badge"
import { isMarketplaceServerEnabled } from "@/lib/marketplace/flag"
import type { MarketplaceDetailResponse } from "@/lib/marketplace/types"
import { marketplaceUpstreamUrl, safeMarketplaceId } from "@/lib/marketplace/upstream"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const STRATEGIES = new Set(["btl", "hmo", "brrrr", "flip", "sa", "r2r", "development"])

type Ctx = { params: Promise<{ id: string }> }

function queryCoord(value: string | null): number | null {
  if (value == null || value.trim() === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function placeholderRedirect(request: Request, strategy: string) {
  const url = new URL(placeholderForStrategy(strategy), request.url)
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } })
}

export async function GET(request: Request, ctx: Ctx) {
  if (!isMarketplaceServerEnabled()) {
    return NextResponse.json(
      { error: { code: "feature_disabled", message: "Marketplace is not available." } },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    )
  }
  const { id } = await ctx.params
  if (!safeMarketplaceId(id)) return placeholderRedirect(request, "btl")

  const auth = await getComplianceAuth(request)
  if (auth.status !== "signed_in") return placeholderRedirect(request, "btl")

  const key = process.env.GOOGLE_MAPS_API_KEY?.trim()
  const incoming = new URL(request.url)
  const askedStrategy = incoming.searchParams.get("strategy")
  let strategy = STRATEGIES.has(askedStrategy ?? "") ? (askedStrategy as string) : "btl"
  const queryLat = queryCoord(incoming.searchParams.get("lat"))
  const queryLng = queryCoord(incoming.searchParams.get("lng"))
  let lat: number | null = queryLat
  let lng: number | null = queryLng
  if (lat == null || lng == null) {
    try {
      const detail = await fetch(marketplaceUpstreamUrl(`deals/${id}`), {
        headers: { Accept: "application/json", Authorization: `Bearer ${auth.accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      })
      if (!detail.ok) return placeholderRedirect(request, strategy)
      const body = (await detail.json()) as MarketplaceDetailResponse
      strategy = body.deal?.strategy || strategy
      lat = body.deal?.image?.lat ?? null
      lng = body.deal?.image?.lng ?? null
    } catch {
      return placeholderRedirect(request, strategy)
    }
  }

  if (!key || lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return placeholderRedirect(request, strategy)
  }

  const location = `${lat},${lng}`
  try {
    const metadataUrl = new URL("https://maps.googleapis.com/maps/api/streetview/metadata")
    metadataUrl.searchParams.set("location", location)
    metadataUrl.searchParams.set("source", "outdoor")
    metadataUrl.searchParams.set("key", key)
    const metadata = await fetch(metadataUrl, { signal: AbortSignal.timeout(10_000) })
    const meta = (await metadata.json().catch(() => null)) as { status?: string } | null
    if (!metadata.ok || meta?.status !== "OK") return placeholderRedirect(request, strategy)

    const imageUrl = new URL("https://maps.googleapis.com/maps/api/streetview")
    imageUrl.searchParams.set("size", "640x400")
    imageUrl.searchParams.set("location", location)
    imageUrl.searchParams.set("source", "outdoor")
    imageUrl.searchParams.set("key", key)
    const image = await fetch(imageUrl, { signal: AbortSignal.timeout(15_000) })
    const type = image.headers.get("content-type") || ""
    if (!image.ok || !type.startsWith("image/")) return placeholderRedirect(request, strategy)
    const bytes = await image.arrayBuffer()
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=3600",
      },
    })
  } catch {
    return placeholderRedirect(request, strategy)
  }
}
