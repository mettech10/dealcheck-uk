import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children?: React.ReactNode }) =>
    React.createElement("a", { href, ...props }, children),
}))

import { DealCard } from "@/components/marketplace/deal-card"
import { badgeFromScoreLabel, canViewMarketplace, placeholderForStrategy } from "@/lib/marketplace/badge"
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
    image: { kind: "placeholder", lat: null, lng: null },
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
  test("uses the placeholder and ignores any photo field", () => {
    const html = renderToStaticMarkup(
      React.createElement(DealCard, {
        deal: { ...deal(), photoUrl: "https://media.rightmove.co.uk/listing.jpg" } as MarketplaceCard,
      }),
    )
    expect(html).toContain(placeholderForStrategy("hmo"))
    expect(html).toContain("Rusholme M14")
    expect(html).toContain("Fair")
    expect(html).toContain("Article 4")
    expect(html).toContain("Licence needed")
    expect(html).toContain("Low comp confidence")
    expect(html).not.toContain("rightmove")
    expect(html).not.toContain("image-proxy")
    expect(html).not.toContain("listing.jpg")
    expect(html).toContain("/analyse?from=marketplace")
  })

  test("street view uses the same-origin route and shows the Google credit", () => {
    const html = renderToStaticMarkup(
      React.createElement(DealCard, {
        deal: deal({
          image: { kind: "streetview", lat: 53.45, lng: -2.22 },
          compConfidence: "high",
          flags: [],
        }),
      }),
    )
    expect(html).toContain("/api/marketplace/streetview/deal-1")
    expect(html).toContain("© Google")
    expect(html).not.toContain("maps.googleapis.com")
    expect(html).not.toContain("key=")
  })
})
