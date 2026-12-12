/**
 * Deal Package PDF — live market evidence lifted from the results page.
 *
 * The PDF used to read comparables and Article 4 only from the Flask
 * `backendData` payload, which is usually empty — the results page fetches
 * that evidence client-side (PropertyData sold route, Bright Data rental /
 * Rightmove-sold scrapers, Supabase Article 4 checker) after render. These
 * types carry exactly what the page displayed into POST /api/generate-pdf,
 * so the report always matches the on-screen numbers (a hard rule for the
 * Deal Packaging Engine).
 *
 * Every field is optional: sources resolve independently and the PDF
 * falls back to `backendData` per-section when a field is absent.
 */

export interface PdfSoldComp {
  address: string
  price: number
  date?: string
  propertyType?: string
  tenure?: string
  /** Display source, e.g. "Rightmove sold" or "Land Registry". */
  source?: string
}

export interface PdfRentalComp {
  address: string
  monthlyRent: number
  bedrooms?: number | null
  propertyType?: string
}

export interface PdfArvComp {
  address: string
  price: number
  dateSold?: string
  propertyType?: string
  bedrooms?: number | null
  source: "rightmove_sold" | "land_registry"
}

export interface PdfArticle4 {
  status: "active" | "proposed" | "none" | "unknown"
  summary?: string
  councils?: string[]
}

export interface DealPdfEvidence {
  /** Land Registry / PropertyData sold sales (Market Comparables sold tab). */
  soldComps?: PdfSoldComp[]
  soldAverage?: number | null
  /** Every sold price behind soldAverage (soldComps keeps only 6 for the PDF). */
  soldPrices?: number[]
  /** Live rental listings (Market Comparables rental tab). */
  rentalComps?: PdfRentalComp[]
  /** Every asking rent on the rental tab (rentalComps keeps only 6). */
  rentalRents?: number[]
  rentalSummary?: {
    averageRent: number
    minRent: number
    maxRent: number
    count: number
  } | null
  /** ARV comparable sales (Rightmove-primary GDV/ARV evidence). */
  arvComps?: PdfArvComp[]
  arvSummary?: {
    avgPrice: number | null
    count: number
    low?: number
    high?: number
  } | null
  /** Live Article 4 check (Supabase article4_areas). */
  article4?: PdfArticle4 | null
  /** HMO room rents (PropertyData /rents-hmo or SpareRoom) — the rental
   *  evidence for room-let deals, which never use whole-property lets. */
  roomComps?: PdfRoomComp[]
  /** Every room rent behind roomComps (roomComps keeps only 9 for the PDF). */
  roomRents?: number[]
  roomSummary?: PdfRoomSummary[]
}

// ── HMO room rents ──────────────────────────────────────────────────────

export interface PdfRoomComp {
  title: string
  monthlyRent: number
  roomType?: string
  area?: string
  billsIncluded?: boolean | null
  /** "PropertyData" or "SpareRoom". */
  source: string
}

export interface PdfRoomSummary {
  roomType: string
  avgMonthly: number
  count: number
}

/** True when the deal's rental evidence is room rents, not whole-property lets. */
export function isRoomLetDeal(data: {
  investmentType?: string
  brrrExitStrategy?: string
}): boolean {
  return (
    data.investmentType === "hmo" ||
    (data.investmentType === "brr" && data.brrrExitStrategy === "hmo")
  )
}

/**
 * Maps a /api/comparables/spareroom response — PropertyData room rents or
 * scraped SpareRoom listings — to the PDF's room evidence. Rows without a
 * positive monthly rent are dropped; nothing is estimated.
 */
export function roomEvidenceFromResponse(json: unknown): {
  roomComps: PdfRoomComp[]
  roomSummary: PdfRoomSummary[]
} {
  const d = (json ?? {}) as Record<string, any>
  if (!d.success) return { roomComps: [], roomSummary: [] }
  const source =
    d.source === "propertydata" ? "PropertyData" : d.source ? "SpareRoom" : "Room listings"
  const num = (v: unknown) => {
    const n = typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : Number(v)
    return Number.isFinite(n) ? n : 0
  }
  const roomComps: PdfRoomComp[] = (Array.isArray(d.listings) ? d.listings : [])
    .map((l: Record<string, any>) => {
      const bills = l.billsIncluded ?? l.bills_included
      return {
        title: String(l.title ?? "Room to rent"),
        monthlyRent: Math.round(
          num(l.monthly_rent ?? l.rentPcm ?? l.price_pcm ?? l.monthlyRent),
        ),
        roomType: l.room_type ?? l.roomType ?? undefined,
        area: l.area ?? l.address ?? l.postcode ?? undefined,
        billsIncluded:
          bills === true || bills === "Yes" ? true : bills === false || bills === "No" ? false : null,
        source,
      }
    })
    .filter((c: PdfRoomComp) => c.monthlyRent > 0)
  const roomSummary: PdfRoomSummary[] = (Array.isArray(d.roomSummaries) ? d.roomSummaries : [])
    .map((r: Record<string, any>) => ({
      roomType: String(r.roomType ?? ""),
      avgMonthly: Math.round(num(r.avgMonthly)),
      count: Math.round(num(r.count)),
    }))
    .filter((r: PdfRoomSummary) => r.roomType && r.avgMonthly > 0)
  return { roomComps, roomSummary }
}
