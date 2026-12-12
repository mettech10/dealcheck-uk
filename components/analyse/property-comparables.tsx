"use client"
import { soldPriceDifference } from "@/lib/valuation"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { formatCurrency } from "@/lib/calculations"
import { Home, PoundSterling, TrendingUp, MapPin, ExternalLink, BedDouble } from "lucide-react"
import { SpareRoomListings } from "./spareroom-listings"
import { useLoadingTracker } from "@/lib/useLoadingTracker"
import type { DealPdfEvidence } from "@/lib/pdfEvidence"

// ── Sold Comparables Types ────────────────────────────────────────────────
interface ComparableSale {
  price: number
  date: string
  street: string
  town?: string
  propertyType?: string
  tenure?: string
  bedrooms?: number | null
  listingUrl?: string | null
}

interface SoldData {
  sales: ComparableSale[]
  average: number
  count: number
  radiusMiles?: number
}

// ── Rental Comparables Types ──────────────────────────────────────────────
interface RentalListing {
  address: string
  monthlyRent: number
  rentLabel?: string | null
  bedrooms?: number
  propertyType: string
  imageUrl?: string
  listingUrl?: string
  agent?: string
  addedOn?: string
  priceFrequency?: string
  distance?: string | number | null
  source?: string
}

interface RentalData {
  listings: RentalListing[]
  count: number
  averageRent: number
  minRent: number
  maxRent: number
  message?: string
  searchArea?: string
}

// ── Rental Estimate (legacy PropertyData) ─────────────────────────────────
interface RentalEstimate {
  monthly: number
  confidence: string
  range?: { low: number; high: number }
}

// ── Props ─────────────────────────────────────────────────────────────────
/** Data lifted to parent when sold/rental comparables finish loading */
export interface ComparablesLoadedData {
  avgSoldPrice: number | null
  soldCount: number
  radiusMiles: number | null
  estimatedRent: number | null
  rentRange: { low: number; high: number } | null
  grossYield: number | null
  postcode: string
  /** Where the sold comps (and therefore the average) came from —
   *  "rightmove_sold" (primary) or "propertydata"/Flask (Land Registry). */
  soldSource?: string
}

interface PropertyComparablesProps {
  postcode: string
  bedrooms: number
  currentPrice?: number
  propertyType?: string
  propertyTypeDetail?: string
  tenureType?: string
  investmentType?: string
  /** BRRRR exit strategy — a BRRRR deal exiting to HMO needs room-rate
   *  comparables, not single-let AST rents. */
  brrrExitStrategy?: "btl" | "hmo" | "sa"
  onDataLoaded?: (data: ComparablesLoadedData) => void
  /** Lifts the comparable LISTS (not just summaries) for the Deal Package
   *  PDF so the report shows the same evidence as this card. */
  onEvidence?: (partial: Partial<DealPdfEvidence>) => void
}

// Strategies that should show rental comparables
const RENTAL_STRATEGIES = new Set(["btl", "brr", "r2sa", "development"])

/** Land Registry addresses arrive fully upper-cased ("BROOKBANK, LEIGH") —
 *  normalise to title case, keeping postcodes in caps. */
function displayAddress(address: string): string {
  const letters = address.replace(/[^a-zA-Z]/g, "")
  if (!letters || letters !== letters.toUpperCase()) return address
  return address
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\b/gi, (m) => m.toUpperCase())
}

export function PropertyComparables({
  postcode,
  bedrooms,
  currentPrice,
  propertyType,
  propertyTypeDetail,
  tenureType,
  investmentType,
  brrrExitStrategy,
  onDataLoaded,
  onEvidence,
}: PropertyComparablesProps) {
  // Loading-tracker key for the full-page overlay on /analyse. Both
  // `propertyData` (sold + rental from PropertyData) and `comparables`
  // (the comp lists this component renders) are driven by this one
  // fetch — mark both done together so the overlay can lift.
  const { markDone } = useLoadingTracker()
  const [soldData, setSoldData] = useState<SoldData | null>(null)
  const [soldSource, setSoldSource] = useState<string>("")
  const [rentalEstimate, setRentalEstimate] = useState<RentalEstimate | null>(null)
  const [rentalListings, setRentalListings] = useState<RentalData | null>(null)
  const [loading, setLoading] = useState(true)
  const [rentalLoading, setRentalLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<"sold" | "rental" | "rooms">("sold")
  const [error, setError] = useState<string | null>(null)

  // BRRRR exiting to HMO is operationally an HMO — its rental evidence is
  // room rates, so surface the Room Listings tab and open on it.
  const isHmoDeal =
    investmentType === "hmo" ||
    (investmentType === "brr" && brrrExitStrategy === "hmo")
  // Room-let deals use room rents only — whole-property lets are a
  // different market and never shown as an HMO's rental evidence.
  const showRentals = RENTAL_STRATEGIES.has(investmentType || "btl") && !isHmoDeal
  const showRoomListings = isHmoDeal

  // Fetch sold comparables + rental estimate
  useEffect(() => {
    async function fetchComparables() {
      if (!postcode) {
        // No postcode supplied → component renders nothing; still flip
        // the tracker keys so the overlay can lift.
        markDone("propertyData")
        markDone("comparables")
        return
      }
      setLoading(true)
      setError(null)

      try {
        const [soldRes, rentalRes] = await Promise.all([
          fetch("/api/comparables/sold", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              postcode,
              bedrooms,
              ...(propertyTypeDetail ? { propertyTypeDetail } : {}),
              ...(propertyType ? { propertyType } : {}),
              ...(tenureType ? { tenureType } : {}),
            }),
          }),
          fetch("/api/comparables/rental", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ postcode, bedrooms }),
          }),
        ])

        const soldJson = await soldRes.json()
        const rentalJson = await rentalRes.json()

        let loadedSold: SoldData | null = null
        let loadedRental: RentalEstimate | null = null

        if (soldJson.success) {
          const d = soldJson.data || {
            sales: soldJson.sales || [],
            average: soldJson.average || 0,
            count: soldJson.count || 0,
          }
          setSoldData(d)
          setSoldSource(soldJson.source || "")
          loadedSold = d
          // Lift the sold list for the Deal Package PDF.
          onEvidence?.({
            soldComps: (d.sales ?? [])
              .slice(0, 6)
              .map((sale: ComparableSale) => ({
                address: sale.street,
                price: sale.price,
                date: sale.date,
                propertyType: sale.propertyType,
                tenure: sale.tenure,
                source:
                  soldJson.source === "rightmove_sold"
                    ? "Rightmove sold"
                    : "Land Registry",
              })),
            soldAverage: d.average ?? null,
            soldPrices: (d.sales ?? [])
              .map((sale: ComparableSale) => sale.price)
              .filter((p: number) => p > 0),
          })
        }

        if (rentalJson.success && rentalJson.data) {
          setRentalEstimate(rentalJson.data)
          loadedRental = rentalJson.data
        }

        // Lift data to parent for House Valuation card
        if (onDataLoaded) {
          const avgSold = loadedSold?.average ?? null
          const rentEst = loadedRental?.monthly ?? null
          const grossYield =
            avgSold && avgSold > 0 && rentEst
              ? ((rentEst * 12) / avgSold) * 100
              : null
          onDataLoaded({
            avgSoldPrice: avgSold,
            soldCount: loadedSold?.count ?? 0,
            radiusMiles: loadedSold?.radiusMiles ?? null,
            estimatedRent: rentEst,
            rentRange: loadedRental?.range ?? null,
            grossYield,
            postcode,
            soldSource: soldJson.source || undefined,
          })
        }

        if (!soldJson.success && !rentalJson.success) {
          setError("Could not fetch comparables for this postcode")
        }
      } catch {
        setError("Failed to load comparables")
      } finally {
        setLoading(false)
        markDone("propertyData")
        markDone("comparables")
      }
    }

    fetchComparables()
  }, [postcode, bedrooms, propertyType, propertyTypeDetail, tenureType, markDone])

  // Fetch live rental listings (separate call — only for rental strategies)
  useEffect(() => {
    if (!showRentals || !postcode) return

    async function fetchRentalListings() {
      setRentalLoading(true)
      try {
        const res = await fetch("/api/comparables/rental-listings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            postcode,
            bedrooms,
            ...(propertyType ? { propertyType } : {}),
            ...(propertyTypeDetail ? { propertyTypeDetail } : {}),
            strategy: investmentType || "btl",
          }),
        })
        const json = await res.json()
        if (json.success && json.data) {
          setRentalListings(json.data)
          // Lift the rental list for the Deal Package PDF.
          const d: RentalData = json.data
          onEvidence?.({
            rentalRents: (d.listings ?? []).map((l) => l.monthlyRent).filter((n) => n > 0),
            rentalComps: (d.listings ?? []).slice(0, 6).map((l) => ({
              address: l.address,
              monthlyRent: l.monthlyRent,
              bedrooms: l.bedrooms ?? null,
              propertyType: l.propertyType,
            })),
            rentalSummary: {
              averageRent: d.averageRent,
              minRent: d.minRent,
              maxRent: d.maxRent,
              count: d.count,
            },
          })
        }
      } catch {
        // Rental listings fetch failed — not critical
      } finally {
        setRentalLoading(false)
      }
    }

    fetchRentalListings()
  }, [postcode, bedrooms, propertyType, propertyTypeDetail, investmentType, showRentals])

  // ── Loading State ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Market Comparables</CardTitle>
          <CardDescription>Loading sold prices and rental data...</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    )
  }

  // ── Error / Empty State ─────────────────────────────────────────────────
  if (error && !soldData) {
    return (
      <Card className="border-dashed">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Market Comparables</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <MapPin className="size-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground max-w-[280px]">
              Comparable data is unavailable for this postcode right now. Try again later.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const priceDiff = soldPriceDifference(soldData?.average, currentPrice)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Market Comparables</CardTitle>
          <Badge variant="outline" className="text-xs">
            {postcode}
          </Badge>
        </div>
        {/* Tab buttons */}
        <div className="flex gap-1 mt-2">
          <button
            onClick={() => setActiveTab("sold")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeTab === "sold"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            <Home className="inline size-3 mr-1" />
            Sold Prices
          </button>
          {/* Room rates lead for HMO deals — they're the strategy-matched
              rental evidence; AST rents stay available behind them. */}
          {showRoomListings && (
            <button
              onClick={() => setActiveTab("rooms")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === "rooms"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <BedDouble className="inline size-3 mr-1" />
              Room Listings
            </button>
          )}
          {showRentals && (
            <button
              onClick={() => setActiveTab("rental")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === "rental"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <PoundSterling className="inline size-3 mr-1" />
              Rental
              {rentalListings && rentalListings.count > 0 && (
                <span className="ml-1 bg-primary-foreground/20 text-[10px] px-1 rounded">
                  {rentalListings.count}
                </span>
              )}
            </button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* ── SOLD TAB ─────────────────────────────────────────────── */}
        {activeTab === "sold" && (
          <>
            <CardDescription className="text-xs">
              {soldSource === "rightmove_sold"
                ? "Recent sales from Rightmove sold listings"
                : "Recent sales from Land Registry"}
              {propertyTypeDetail ? ` · ${propertyTypeDetail.replace(/-/g, " ")}` : ""}
              {tenureType ? ` · ${tenureType}` : ""}
              {soldData && soldData.radiusMiles && soldData.radiusMiles > 0
                ? ` · within ${soldData.radiusMiles.toFixed(1)} mile${soldData.radiusMiles.toFixed(1) === "1.0" ? "" : "s"}`
                : ""}
            </CardDescription>

            {/* Average Price */}
            {soldData && soldData.average > 0 && (
              <div className="min-w-0 border-t border-border pt-3">
                <div className="text-sm text-muted-foreground">Average Sold Price</div>
                <div className="text-2xl font-bold text-foreground">
                  {formatCurrency(soldData.average)}
                </div>
                {priceDiff !== null && (
                  <div className={`text-sm mt-1 ${priceDiff < 0 ? "text-destructive" : "text-success"}`}>
                    {Math.abs(priceDiff).toFixed(1)}% {priceDiff > 0 ? "above" : priceDiff < 0 ? "below" : "difference from"} asking price
                  </div>
                )}
              </div>
            )}

            {/* Rental Estimate (from PropertyData / LR fallback) */}
            {rentalEstimate && rentalEstimate.monthly > 0 && (
              <div className="min-w-0 border-t border-border pt-3">
                <div className="text-sm text-muted-foreground">Estimated Monthly Rent</div>
                <div className="text-lg font-bold text-foreground">
                  {formatCurrency(rentalEstimate.monthly)}
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </div>
                {rentalEstimate.range && (
                  <div className="text-xs text-muted-foreground mt-1">
                    Range: {formatCurrency(rentalEstimate.range.low)} – {formatCurrency(rentalEstimate.range.high)}
                  </div>
                )}
                {currentPrice && rentalEstimate.monthly > 0 && (
                  <div className="flex items-center gap-1.5 mt-2 text-xs">
                    <TrendingUp className="size-3 text-success" />
                    <span className="text-muted-foreground">Gross Yield:</span>
                    <span className="font-bold text-success">
                      {(((rentalEstimate.monthly * 12) / currentPrice) * 100).toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Recent Sales List */}
            {soldData && soldData.sales.length > 0 && (
              <div className="space-y-2">
                <div className="text-sm font-medium">Recent Sales ({soldData.count} found)</div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {soldData.sales.slice(0, 8).map((sale, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between border-b border-border py-2.5 text-sm"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{formatCurrency(sale.price)}</span>
                        <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {displayAddress(sale.street)}
                        </span>
                        {(sale.propertyType || sale.tenure) && (
                          <div className="flex gap-1">
                            {sale.propertyType && (
                              <span className="rounded-full bg-quiet px-2 py-0.5 text-[10px] font-semibold capitalize text-foreground">
                                {sale.propertyType}
                              </span>
                            )}
                            {sale.tenure && (
                              <span className="text-[10px] capitalize rounded bg-muted text-muted-foreground px-1.5 py-0.5">
                                {sale.tenure}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <span className="text-xs text-muted-foreground">
                          {new Date(sale.date).toLocaleDateString("en-GB", {
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                        {sale.listingUrl && (
                          <a
                            href={sale.listingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:text-primary/80"
                            title="View sold record on Rightmove"
                          >
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rightmove sold prices link */}
            {soldData && postcode && (
              <a
                href={`https://www.rightmove.co.uk/house-prices/${postcode.replace(/\s+/g, "-").toLowerCase()}.html`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 text-xs text-primary hover:text-primary/80 py-2 border-t border-border/30 mt-2"
              >
                View area sold prices on Rightmove
                <ExternalLink className="size-3" />
              </a>
            )}

            {soldData && soldData.sales.length === 0 && (
              <div className="text-sm text-muted-foreground text-center py-4">
                No recent sales found for this postcode or nearby area
              </div>
            )}
          </>
        )}

        {/* ── ROOM LISTINGS TAB (HMO) ──────────────────────────────── */}
        {activeTab === "rooms" && showRoomListings && (
          <SpareRoomListings postcode={postcode} />
        )}

        {/* ── RENTAL TAB ───────────────────────────────────────────── */}
        {activeTab === "rental" && showRentals && (
          <>
            <CardDescription className="text-xs">
              Rental comparables · {bedrooms} bed
              {propertyTypeDetail ? ` · ${propertyTypeDetail.replace(/-/g, " ")}` : ""}
              {rentalListings?.searchArea ? ` · ${rentalListings.searchArea}` : ""}
              {rentalListings && ` · ${rentalListings.count} found`}
            </CardDescription>

            {isHmoDeal && (
              <p className="text-xs text-muted-foreground">
                These are single-let (AST) rents — useful for refinance
                underwriting. For your HMO exit, see the Room Listings tab for
                room-rate comparables.
              </p>
            )}

            {rentalLoading && (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            )}

            {!rentalLoading && rentalListings && rentalListings.listings.length > 0 && (
              <>
                {/* Summary stats */}
                <div className="min-w-0 border-t border-border pt-3">
                  <div className="text-sm text-muted-foreground">Average Rent</div>
                  <div className="text-2xl font-bold text-foreground">
                    {formatCurrency(rentalListings.averageRent)}
                    <span className="text-sm font-normal text-muted-foreground"> pcm</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    Range: {formatCurrency(rentalListings.minRent)} – {formatCurrency(rentalListings.maxRent)} pcm
                  </div>
                  {currentPrice && rentalListings.averageRent > 0 && (
                    <div className="flex items-center gap-1.5 mt-2 text-xs">
                      <TrendingUp className="size-3 text-success" />
                      <span className="text-muted-foreground">Gross Yield (avg rent):</span>
                      <span className="font-bold text-success">
                        {(((rentalListings.averageRent * 12) / currentPrice) * 100).toFixed(2)}%
                      </span>
                    </div>
                  )}
                </div>

                {/* Listing cards */}
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {rentalListings.listings.map((listing, i) => (
                    <div
                      key={i}
                      className="flex gap-3 border-b border-border py-2.5 text-sm"
                    >
                      {/* Thumbnail or placeholder */}
                      <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-quiet">
                        {listing.imageUrl ? (
                          <img
                            src={listing.imageUrl}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Home className="size-5 text-muted-foreground/40" />
                        )}
                      </div>

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-foreground">
                              {formatCurrency(listing.monthlyRent)}
                              <span className="text-xs font-normal text-muted-foreground"> pcm</span>
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {listing.address}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              {listing.bedrooms && (
                                <span className="rounded-full bg-quiet px-2 py-0.5 text-[10px] font-semibold text-foreground">
                                  {listing.bedrooms} bed
                                </span>
                              )}
                              {listing.propertyType && (
                                <span className="text-[10px] rounded bg-muted text-muted-foreground px-1.5 py-0.5 capitalize truncate max-w-[120px]">
                                  {listing.propertyType}
                                </span>
                              )}
                              {listing.distance != null && (
                                <span className="text-[10px] rounded bg-muted text-muted-foreground px-1.5 py-0.5">
                                  {Number(listing.distance).toFixed(1)}km
                                </span>
                              )}
                            </div>
                          </div>

                          {/* External link */}
                          {listing.listingUrl && (
                            <a
                              href={listing.listingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 text-primary hover:text-primary/80"
                              title="View listing"
                            >
                              <ExternalLink className="size-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary bar */}
                <div className="text-xs text-muted-foreground text-center pt-2 border-t">
                  {rentalListings.count} rental comparable{rentalListings.count !== 1 ? "s" : ""} found
                  {" · "}Average rent: {formatCurrency(rentalListings.averageRent)} pcm
                  {" · "}Range: {formatCurrency(rentalListings.minRent)} – {formatCurrency(rentalListings.maxRent)} pcm
                </div>

                {/* Browse links */}
                <div className="flex items-center justify-center gap-4 pt-1">
                  <a
                    href={`https://www.rightmove.co.uk/property-to-rent/find.html?searchLocation=${encodeURIComponent(postcode)}&minBedrooms=${bedrooms}&maxBedrooms=${bedrooms}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary hover:text-primary/80"
                  >
                    Browse rentals on Rightmove
                    <ExternalLink className="size-3" />
                  </a>
                  <a
                    href={`https://www.zoopla.co.uk/to-rent/details/${postcode.replace(/\s+/g, "-").toLowerCase()}/?beds_min=${bedrooms}&beds_max=${bedrooms}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary hover:text-primary/80"
                  >
                    Browse on Zoopla
                    <ExternalLink className="size-3" />
                  </a>
                </div>

                {investmentType === "r2sa" && (
                  <div className="border-l-2 border-warning py-1 pl-3 text-xs text-warning">
                    SA comparables are approximate — nightly rates converted to monthly estimates.
                  </div>
                )}
              </>
            )}

            {!rentalLoading && (!rentalListings || rentalListings.listings.length === 0) && (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <PoundSterling className="size-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {rentalListings?.message || "No rental comparables found in this area"}
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
