import { placeholderForStrategy } from "@/lib/marketplace/badge"
import type { MarketplaceCard, MarketplaceImage, MarketplaceImageSource } from "@/lib/marketplace/types"

export type CardImageStage = "listing" | "streetview" | "placeholder"

/** Nested contract, plus the previous top-level names if a caller still sends them. */
type PhotoDeal = Pick<MarketplaceCard, "id" | "strategy" | "image"> & {
  image_url?: string | null
  image_source?: string | null
}

function httpUrl(value: string | null | undefined): string | null {
  if (!value || value.includes("/api/scraper/image-proxy")) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
    return parsed.toString()
  } catch {
    return null
  }
}

function finiteCoord(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function readImage(deal: PhotoDeal): {
  url: string | null
  lat: number | null
  lng: number | null
} {
  const image: Partial<MarketplaceImage> | null | undefined = deal.image
  return {
    url: httpUrl(image?.url ?? deal.image_url),
    lat: finiteCoord(image?.lat),
    lng: finiteCoord(image?.lng),
  }
}

/** Listing when an http(s) photo URL is present. */
export function listingPhotoUrl(deal: PhotoDeal): string | null {
  return readImage(deal).url
}

/** Street View when the photo URL is absent and both coordinates are present. */
export function streetViewPoint(deal: PhotoDeal): { lat: number; lng: number } | null {
  const image = readImage(deal)
  if (image.url || image.lat == null || image.lng == null) return null
  return { lat: image.lat, lng: image.lng }
}

/** Same-origin image URL. The Google key stays on the server. */
export function streetViewImagePath(deal: PhotoDeal): string {
  const point = streetViewPoint(deal)
  const query = new URLSearchParams()
  if (point) {
    query.set("lat", String(point.lat))
    query.set("lng", String(point.lng))
  }
  if (deal.strategy) query.set("strategy", deal.strategy)
  const qs = query.toString()
  return `/api/marketplace/streetview/${encodeURIComponent(deal.id)}${qs ? `?${qs}` : ""}`
}

/** Listing photo, then Street View, then the branded placeholder. */
export function initialCardImageStage(deal: PhotoDeal): CardImageStage {
  if (listingPhotoUrl(deal)) return "listing"
  if (streetViewPoint(deal)) return "streetview"
  return "placeholder"
}

export function fallbackCardImageStage(stage: CardImageStage): CardImageStage {
  if (stage === "listing") return "streetview"
  return "placeholder"
}

export function cardImageSrc(deal: PhotoDeal, stage: CardImageStage): string {
  if (stage === "listing") return listingPhotoUrl(deal) ?? placeholderForStrategy(deal.strategy)
  if (stage === "streetview") return streetViewImagePath(deal)
  return placeholderForStrategy(deal.strategy)
}

export function cardImageAlt(areaLabel: string, strategyLabel: string, stage: CardImageStage): string {
  if (stage === "listing") return `Listing photo, ${areaLabel}`
  if (stage === "streetview") return `Street View near ${areaLabel}`
  return `${strategyLabel} placeholder`
}

export function cardImageKind(deal: PhotoDeal): MarketplaceImageSource {
  return initialCardImageStage(deal)
}
