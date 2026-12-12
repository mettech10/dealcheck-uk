"use client"

import { useState, useEffect } from "react"
import { ExternalLink, Loader2, Home, RotateCcw } from "lucide-react"
import { useLoadingTracker } from "@/lib/useLoadingTracker"

interface SpareRoomListing {
  title: string
  rentPcm: number | null
  roomType: string
  billsIncluded: boolean | null
  area: string
  distanceKm: number | null
  listingUrl: string
  imageUrl: string
  source: string
  // Additional fields from live scraper
  listing_url?: string
  image_url?: string
  thumbnailUrl?: string
  monthly_rent?: number
  price_pcm?: number
}

interface SpareRoomListingsProps {
  postcode: string
}

export function SpareRoomListings({ postcode }: SpareRoomListingsProps) {
  const { markDone } = useLoadingTracker()
  const [listings, setListings] = useState<SpareRoomListing[]>([])
  const [loading, setLoading] = useState(true)
  const [source, setSource] = useState("")
  const [searchUrl, setSearchUrl] = useState("")
  // Manual retry counter — incrementing it re-triggers the effect.
  // Not in the loading-tracker dep so a retry can't re-block the
  // overlay (overlay already lifted after first attempt).
  const [retryNonce, setRetryNonce] = useState(0)

  const district = postcode.split(" ")[0] || postcode

  useEffect(() => {
    if (!postcode) {
      // Component rendered without a postcode (shouldn't happen on the
      // HMO results path but be defensive) — don't leave the overlay
      // hanging on this key.
      markDone("spareRoom")
      return
    }

    setLoading(true)

    // Use the same Next.js proxy route that powers the HMO Rental Comparables
    // section (HmoComparables). Same data, same source — no CORS surface,
    // and stays in sync with the working component.
    fetch(`/api/comparables/spareroom`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postcode: postcode.toUpperCase(), maxResults: 20 }),
    })
      .then((r) => r.json())
      .then((data) => {
        console.log("[Room Listings tab] source:", data?.source, "count:", (data?.listings || []).length)
        if (data.success) {
          setListings(data.listings || [])
          setSource(data.source || "")
          setSearchUrl(data.searchUrl || `https://www.spareroom.co.uk/flatshare/?search_by=postcode&search=${encodeURIComponent(postcode)}`)
        }
      })
      .catch((err) => {
        console.error("[Room Listings tab] Error:", err)
      })
      .finally(() => {
        setLoading(false)
        markDone("spareRoom")
      })
  }, [postcode, markDone, retryNonce])

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8">
        <Loader2 className="size-5 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Fetching live room listings near {postcode}…</p>
      </div>
    )
  }

  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Home className="size-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          No live room listings found for {district}.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-quiet px-[22px] text-sm font-semibold text-foreground transition-colors hover:bg-quiet-hover"
          >
            <RotateCcw className="size-3.5" />
            Try again
          </button>
          {searchUrl && (
            <a
              href={searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-quiet px-[22px] text-sm font-semibold text-foreground transition-colors hover:bg-quiet-hover"
            >
              Search SpareRoom manually
              <ExternalLink className="size-3.5 text-muted-foreground" />
            </a>
          )}
        </div>
      </div>
    )
  }

  // Calculate summary
  const rents = listings.filter((l) => getRent(l) > 0).map((l) => getRent(l))
  const avgRent = rents.length > 0 ? Math.round(rents.reduce((a, b) => a + b, 0) / rents.length) : 0

  return (
    <div className="flex flex-col gap-3">
      {/* Source badge */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground">
          {listings.length} room{listings.length !== 1 ? "s" : ""} found
          {avgRent > 0 && ` · Avg: £${avgRent} pcm`}
          {source && ` · Source: ${source === "spareroom" ? "SpareRoom" : source}`}
        </p>
      </div>

      {/* Listing cards */}
      <div className="flex flex-col divide-y divide-border border-y border-border">
        {listings.map((lst, i) => {
          const rent = getRent(lst)
          const url = lst.listingUrl || lst.listing_url || ""
          const img = lst.imageUrl || lst.image_url || lst.thumbnailUrl || ""

          return (
            <div
              key={i}
              className="flex items-start gap-3 py-3 transition-colors hover:bg-surface-2"
            >
              {/* Photo */}
              <div className="flex h-[60px] w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-quiet">
                {img ? (
                  <img
                    src={img}
                    alt="Room"
                    className="w-full h-full object-cover"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = "none"
                    }}
                  />
                ) : (
                  <Home className="size-5 text-muted-foreground/30" />
                )}
              </div>

              {/* Details */}
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {rent > 0 && (
                      <p className="text-sm font-bold text-foreground">
                        £{rent.toLocaleString()} pcm
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground truncate">
                      {lst.area || lst.title || district}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {lst.roomType && lst.roomType !== "Unknown" && (
                        <span className="rounded-full bg-quiet px-2 py-0.5 text-[10px] font-semibold text-foreground">
                          {lst.roomType}
                        </span>
                      )}
                      {lst.billsIncluded === true && (
                        <span className="rounded-full bg-quiet px-2 py-0.5 text-[10px] font-semibold text-success">
                          Bills incl.
                        </span>
                      )}
                      {lst.distanceKm != null && lst.distanceKm > 0 && (
                        <span className="text-[10px] rounded bg-muted text-muted-foreground px-1.5 py-0.5">
                          {lst.distanceKm.toFixed(1)}km
                        </span>
                      )}
                    </div>
                  </div>

                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-primary hover:text-primary/80"
                      title="View listing"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>

                {url && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary hover:underline mt-1"
                  >
                    View room on SpareRoom →
                  </a>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Browse link */}
      {searchUrl && (
        <div className="text-center pt-1">
          <a
            href={searchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline"
          >
            Browse all rooms on SpareRoom in {district} →
          </a>
        </div>
      )}
    </div>
  )
}

/** Extract rent from various field name patterns */
function getRent(l: SpareRoomListing): number {
  return l.rentPcm || l.monthly_rent || l.price_pcm || 0
}
