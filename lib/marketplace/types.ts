import type { EngineAssumption, EngineChecks, EngineFlag } from "@/lib/engine/types"

export type MarketplaceBadge = "Good" | "Fair" | "Poor"

export type MarketplaceImageSource = "listing" | "streetview" | "placeholder"

export interface MarketplaceImage {
  kind?: "streetview" | "placeholder" | "listing"
  source?: MarketplaceImageSource
  url?: string | null
  lat?: number | null
  lng?: number | null
}

export interface MarketplaceCard {
  id: string
  strategy: string
  areaLabel: string
  postcodeDistrict: string
  askingPrice: number
  endValue: number | null
  bmvPct: number | null
  moneyIn: number | null
  monthlyCashflow: number | null
  cashRoiPct: number | null
  grossYieldPct: number | null
  score: number
  scoreLabel: string
  badge: MarketplaceBadge
  compCount: number | null
  compConfidence: string | null
  summary: string
  flags: EngineFlag[]
  /** Listing photo URL from Flask. Hot-linked in the browser, never re-hosted. */
  image_url?: string | null
  /** 'listing' | 'streetview' | 'placeholder' */
  image_source?: MarketplaceImageSource | null
  image?: MarketplaceImage
  firstSeen: string
  methodologyVersion: string
}

export interface MarketplaceDisclaimer {
  status: "pending_legal" | "approved" | string
  text: string | null
}

export interface MarketplaceListResponse {
  deals: MarketplaceCard[]
  nextCursor: string | null
  disclaimer: MarketplaceDisclaimer
  methodologyVersion: string
}

export interface MarketplaceDetail extends MarketplaceCard {
  checks?: EngineChecks
  assumptions?: EngineAssumption[]
}

export interface MarketplaceDetailResponse {
  deal: MarketplaceDetail
  disclaimer: MarketplaceDisclaimer
}
