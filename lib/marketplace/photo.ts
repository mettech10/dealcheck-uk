import { placeholderForStrategy } from "@/lib/marketplace/badge"
import type { MarketplaceCard } from "@/lib/marketplace/types"

export type CardImageStage = "listing" | "streetview" | "placeholder"

type PhotoDeal = Pick<MarketplaceCard, "id" | "strategy" | "image_url" | "image_source" | "image">

function httpsUrl(value: string | null | undefined): string | null {
  if (!value || value.includes("/api/scraper/image-proxy")) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== "https:") return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function listingPhotoUrl(deal: PhotoDeal): string | null {
  const source = deal.image_source ?? deal.image?.source ?? null
  if (source !== "listing") return null
  return httpsUrl(deal.image_url ?? deal.image?.url)
}

function wantsStreetView(deal: PhotoDeal): boolean {
  const source = deal.image_source ?? deal.image?.source ?? deal.image?.kind ?? null
  if (source === "streetview" || source === "listing") return true
  const lat = deal.image?.lat
  const lng = deal.image?.lng
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
}

/** Listing photo, then Street View, then the branded placeholder. */
export function initialCardImageStage(deal: PhotoDeal): CardImageStage {
  if (listingPhotoUrl(deal)) return "listing"
  if (wantsStreetView(deal)) return "streetview"
  return "placeholder"
}

export function fallbackCardImageStage(stage: CardImageStage): CardImageStage {
  if (stage === "listing") return "streetview"
  return "placeholder"
}

export function cardImageSrc(deal: PhotoDeal, stage: CardImageStage): string {
  if (stage === "listing") return listingPhotoUrl(deal) ?? placeholderForStrategy(deal.strategy)
  if (stage === "streetview") return `/api/marketplace/streetview/${deal.id}`
  return placeholderForStrategy(deal.strategy)
}

export function cardImageAlt(areaLabel: string, strategyLabel: string, stage: CardImageStage): string {
  if (stage === "listing") return `Listing photo, ${areaLabel}`
  if (stage === "streetview") return `Street View near ${areaLabel}`
  return `${strategyLabel} placeholder`
}
