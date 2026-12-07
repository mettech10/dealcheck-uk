"use client"

import { useState } from "react"
import { DealCard } from "@/components/marketplace/deal-card"
import { LegalDisclaimer, PreviewBanner } from "@/components/marketplace/legal-disclaimer"
import type { MarketplaceCard, MarketplaceDisclaimer } from "@/lib/marketplace/types"

const STRATEGIES = [
  ["", "Any strategy"],
  ["btl", "Buy to let"],
  ["hmo", "HMO"],
  ["brrrr", "BRRRR"],
  ["flip", "Flip"],
  ["sa", "Short stay"],
  ["r2r", "Rent to rent"],
  ["development", "Development"],
] as const

const BADGES = [
  ["", "Any badge"],
  ["Good", "Good"],
  ["Fair", "Fair"],
  ["Poor", "Poor"],
] as const

export function MarketplaceBrowser({
  initialDeals,
  initialCursor,
  disclaimer,
  preview,
}: {
  initialDeals: MarketplaceCard[]
  initialCursor: string | null
  disclaimer: MarketplaceDisclaimer
  preview: boolean
}) {
  const [deals, setDeals] = useState(initialDeals)
  const [cursor, setCursor] = useState(initialCursor)
  const [note, setNote] = useState(disclaimer)
  const [strategy, setStrategy] = useState("")
  const [badge, setBadge] = useState("")
  const [district, setDistrict] = useState("")
  const [minScore, setMinScore] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function load(options: { append: boolean; cursor?: string | null }) {
    const query = new URLSearchParams()
    if (strategy) query.set("strategy", strategy)
    if (badge) query.set("badge", badge)
    if (district.trim()) query.set("district", district.trim())
    if (minScore.trim()) query.set("minScore", minScore.trim())
    query.set("limit", "20")
    if (options.cursor) query.set("cursor", options.cursor)
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/marketplace/deals?${query}`, { cache: "no-store" })
      if (!res.ok) {
        setError("Marketplace is unavailable, please try again shortly.")
        return
      }
      const body = (await res.json()) as {
        deals?: MarketplaceCard[]
        nextCursor?: string | null
        disclaimer?: MarketplaceDisclaimer
      }
      const next = body.deals ?? []
      setDeals((current) => (options.append ? [...current, ...next] : next))
      setCursor(body.nextCursor ?? null)
      if (body.disclaimer) setNote(body.disclaimer)
    } catch {
      setError("Marketplace is unavailable, please try again shortly.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Available deals</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Town and postcode district only. Pictures are the listing photo, Street View, or a Metalyzi placeholder.
        </p>
      </div>
      {preview && <PreviewBanner />}
      <LegalDisclaimer disclaimer={note} />
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void load({ append: false })
        }}
      >
        <label className="flex min-w-[9rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Strategy
          <select
            value={strategy}
            onChange={(event) => setStrategy(event.target.value)}
            className="rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
          >
            {STRATEGIES.map(([value, label]) => (
              <option key={value || "any"} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[8rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Badge
          <select
            value={badge}
            onChange={(event) => setBadge(event.target.value)}
            className="rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
          >
            {BADGES.map(([value, label]) => (
              <option key={value || "any-badge"} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[8rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">
          District
          <input
            value={district}
            onChange={(event) => setDistrict(event.target.value)}
            placeholder="M14"
            className="rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
          />
        </label>
        <label className="flex w-28 flex-col gap-1 text-xs text-muted-foreground">
          Min score
          <input
            value={minScore}
            onChange={(event) => setMinScore(event.target.value)}
            inputMode="numeric"
            placeholder="55"
            className="rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
          />
        </label>
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          {loading ? "Loading…" : "Filter"}
        </button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {deals.length === 0 ? (
        <p className="text-sm text-muted-foreground">No deals match these filters.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {deals.map((deal) => (
            <DealCard key={deal.id} deal={deal} />
          ))}
        </div>
      )}
      {cursor && (
        <button
          type="button"
          onClick={() => void load({ append: true, cursor })}
          className="self-center rounded-md border border-border px-4 py-2 text-sm"
        >
          Load more
        </button>
      )}
    </div>
  )
}
