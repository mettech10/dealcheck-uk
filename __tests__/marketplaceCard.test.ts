import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children?: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}))

import { DealCard } from "@/components/marketplace/deal-card"
import { badgeFromScoreLabel, canViewMarketplace, placeholderForStrategy } from "@/lib/marketplace/badge"
import { fallbackCardImageStage, initialCardImageStage, listingPhotoUrl } from "@/lib/marketplace/photo"
import type { MarketplaceCard } from "@/lib/marketplace/types"

function deal(overrides: Partial<MarketplaceCard> = {}): MarketplaceCard {
  return {
    id: "deal-1",
    strategy: "hmo",
    areaLabel: "Rusholme M14",
    postcodeDistrict: "M14",
    askingPrice: 120000,
    endValue: 160000,
    bmvPct: 25,
    moneyIn: 65000,
    monthlyCashflow: 862.5,
    cashRoiPct: 15.92,
    grossYieldPct: 22.5,
    score: 64,
    scoreLabel: "Fair Deal",
    badge: "Fair",
    compCount: 8,
    compConfidence: "low",
    summary: "Five-room HMO below the 20% cash ROI target.",
    flags: [
      { code: "article4", severity: "warning", message: "Article 4 direction" },
      { code: "licence_unknown", severity: "warning", message: "Licence needed before exchange" },
    ],
    image: { source: "placeholder", kind: "placeholder", url: null, lat: null, lng: null },
    firstSeen: "2026-12-07T00:00:00Z",
    methodologyVersion: "2026.12-v1",
    ...overrides,
  }
}

describe("marketplace badge", () => {
  test("maps score labels the same way as the published badge", () => {
    expect(badgeFromScoreLabel("Exceptional")).toBe("Good")
    expect(badgeFromScoreLabel("Good Deal")).toBe("Good")
    expect(badgeFromScoreLabel("Fair Deal")).toBe("Fair")
    expect(badgeFromScoreLabel("Marginal")).toBe("Poor")
    expect(badgeFromScoreLabel("Weak Deal")).toBe("Poor")
    expect(badgeFromScoreLabel("Poor Deal")).toBe("Poor")
  })

  test("non-admins only see an approved disclaimer", () => {
    expect(canViewMarketplace("pending_legal", false)).toBe(false)
    expect(canViewMarketplace("pending_legal", true)).toBe(true)
    expect(canViewMarketplace("approved", false)).toBe(true)
  })
})

describe("marketplace card", () => {
  test("renders the listing photo, credit and alt text, and ignores other photo fields", () => {
    const listing = "https://media.rightmove.co.uk/property-photo/listing.jpg"
    const card = deal({
      image: { source: "listing", kind: "listing", url: listing, lat: null, lng: null },
    })
    const html = renderToStaticMarkup(
      React.createElement(DealCard, {
        deal: { ...card, photoUrl: "https://media.onthemarket.com/ignored.jpg" } as MarketplaceCard,
      }),
    )
    expect(html).toContain(listing)
    expect(html).toContain("Photo: listing agent")
    expect(html).toContain("Listing photo, Rusholme M14")
    expect(html).toContain('class="absolute inset-0 h-full w-full object-cover"')
    expect(html).toContain("Rusholme M14")
    expect(html).toContain("Fair")
    expect(html).toContain("Article 4")
    expect(html).toContain("Licence needed")
    expect(html).toContain("Low comp confidence")
    expect(html).not.toContain("image-proxy")
    expect(html).not.toContain("ignored.jpg")
    expect(html).toContain("/analyse?from=marketplace")
  })

  test("a missing listing URL falls back to Street View, then the placeholder", () => {
    const withPhoto = deal({
      image: {
        source: "listing",
        kind: "listing",
        url: "https://lid.zoocdn.com/photo.jpg",
        lat: 53.45,
        lng: -2.22,
      },
    })
    expect(listingPhotoUrl(withPhoto)).toBe("https://lid.zoocdn.com/photo.jpg")
    expect(initialCardImageStage(withPhoto)).toBe("listing")
    expect(fallbackCardImageStage("listing")).toBe("streetview")
    expect(fallbackCardImageStage("streetview")).toBe("placeholder")
    expect(fallbackCardImageStage("placeholder")).toBe("placeholder")

    const httpPhoto = deal({
      image: { source: "listing", kind: "listing", url: "http://media.onthemarket.com/a.jpg", lat: null, lng: null },
    })
    expect(listingPhotoUrl(httpPhoto)).toBe("http://media.onthemarket.com/a.jpg")

    const broken = deal({
      image: { source: "listing", kind: "listing", url: "javascript:alert(1)", lat: 53.45, lng: -2.22 },
    })
    expect(listingPhotoUrl(broken)).toBeNull()
    expect(initialCardImageStage(broken)).toBe("streetview")

    const proxied = deal({
      image: {
        source: "listing",
        kind: "listing",
        url: "https://metalyzi.co.uk/api/scraper/image-proxy?url=1",
        lat: null,
        lng: null,
      },
    })
    expect(listingPhotoUrl(proxied)).toBeNull()
    expect(initialCardImageStage(proxied)).toBe("placeholder")

    const legacy = {
      ...deal(),
      image_source: "listing",
      image_url: "https://media.rightmove.co.uk/legacy.jpg",
      image: undefined,
    } as unknown as MarketplaceCard
    expect(listingPhotoUrl(legacy)).toBe("https://media.rightmove.co.uk/legacy.jpg")

    const plain = deal()
    expect(initialCardImageStage(plain)).toBe("placeholder")
    const html = renderToStaticMarkup(React.createElement(DealCard, { deal: plain }))
    expect(html).toContain(placeholderForStrategy("hmo"))
    expect(html).not.toContain("Photo: listing agent")
  })

  test("street view uses the same-origin route and shows the Google credit", () => {
    const html = renderToStaticMarkup(
      React.createElement(DealCard, {
        deal: deal({
          image: { source: "streetview", kind: "streetview", url: null, lat: 53.45, lng: -2.22 },
          compConfidence: "high",
          flags: [],
        }),
      }),
    )
    expect(html).toContain("/api/marketplace/streetview/deal-1?")
    expect(html).toContain("lat=53.45")
    expect(html).toContain("lng=-2.22")
    expect(html).toContain("© Google")
    expect(html).not.toContain("maps.googleapis.com")
    expect(html).not.toContain("key=")
  })
})
