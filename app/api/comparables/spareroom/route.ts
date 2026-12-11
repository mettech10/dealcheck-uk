import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/apiAuth"
import { createAdminClient } from "@/lib/supabase/admin"
import { areaUrl, districtOf, scrapeSpareRoomArea, type SpareRoomRoom } from "@/lib/scrapers/spareroom-area-scraper"

/**
 * HMO room listings — /api/comparables/spareroom
 *
 * Live rooms from SpareRoom's public area page for the postcode district
 * (robots-allowed pages only; see lib/scrapers/spareroom-area-scraper.ts),
 * cached 12 hours in scraper_cache. PropertyData /rents-hmo and the backend's
 * SpareRoom scraper were dropped from this path on 11 Dec 2026: PropertyData's
 * room rents weren't reliable, and the backend scraper read pages SpareRoom's
 * robots.txt disallows. With no rooms found, the response carries manual
 * search links instead.
 */

export const maxDuration = 90
export const runtime = "nodejs"

const CACHE_TTL_MS = 12 * 60 * 60 * 1000

interface RoomsPayload {
  district: string
  rooms: SpareRoomRoom[]
  fetchedAt: string
}

function tryAdminClient() {
  try {
    return createAdminClient()
  } catch {
    console.warn("[HMO-ROUTE] Supabase admin env missing — cache disabled")
    return null
  }
}

export async function POST(req: Request) {
  const sessionUser = await getSessionUser()
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 })
  }
  try {
    const body = await req.json()
    const postcode = String(body?.postcode ?? "").trim()
    const maxResults = Math.min(Math.max(Number(body?.maxResults) || 12, 1), 20)

    if (!postcode) {
      return NextResponse.json({ success: false, message: "Postcode is required" }, { status: 400 })
    }
    const district = districtOf(postcode)
    if (!district) {
      return NextResponse.json({ success: false, message: "That postcode doesn't look right." }, { status: 400 })
    }

    const cacheKey = `sr_area_${district}`
    const supabase = tryAdminClient()
    let payload: RoomsPayload | null = null

    if (supabase) {
      const { data: cached } = await supabase
        .from("scraper_cache")
        .select("data, created_at")
        .eq("cache_key", cacheKey)
        .maybeSingle()
      if (cached?.data && Date.now() - new Date(cached.created_at).getTime() < CACHE_TTL_MS) {
        payload = cached.data as RoomsPayload
      }
    }

    if (!payload) {
      // Always scrape the full 20 so one cache entry serves every caller.
      const scrape = await scrapeSpareRoomArea(postcode, 20)
      if (scrape && scrape.rooms.length > 0) {
        payload = { district, rooms: scrape.rooms, fetchedAt: new Date().toISOString() }
        if (supabase) {
          const { error } = await supabase
            .from("scraper_cache")
            .upsert(
              { cache_key: cacheKey, data: payload, source: "spareroom", created_at: payload.fetchedAt },
              { onConflict: "cache_key" },
            )
          if (error) console.warn("[HMO-ROUTE] cache write failed:", error.message)
        }
      }
    }

    const browseUrl = areaUrl(district)

    if (!payload || payload.rooms.length === 0) {
      return NextResponse.json({
        success: true,
        listings: [],
        count: 0,
        source: "manual",
        manualSearch: true,
        searchArea: district,
        searchUrl: browseUrl,
        openrentUrl: `https://www.openrent.co.uk/properties-to-rent/${district.toLowerCase()}`,
        message: `No rooms found on SpareRoom in ${district} right now. Search manually.`,
      })
    }

    const listings = payload.rooms.slice(0, maxResults)
    const rents = listings.map((l) => l.rentPcm)
    return NextResponse.json({
      success: true,
      listings,
      count: listings.length,
      source: "spareroom",
      searchArea: district,
      searchUrl: browseUrl,
      fetchedAt: payload.fetchedAt,
      stats: {
        avgMonthlyRent: Math.round(rents.reduce((a, b) => a + b, 0) / rents.length),
      },
    })
  } catch (error) {
    console.error("[HMO-ROUTE] Error:", error)
    return NextResponse.json({ success: false, message: "Unable to fetch room listings." }, { status: 500 })
  }
}
