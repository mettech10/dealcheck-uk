"use client"

import { useState } from "react"
import Link from "next/link"
import { useAdvisor } from "@/components/advisor/advisor-context"
import { DealFeedback } from "@/components/feedback/deal-feedback"
import { marketplaceAnalyseHref } from "@/lib/analysis-prefill"
import { marketplaceFlagChips, scoreLabelTone } from "@/lib/marketplace/badge"
import {
  cardImageAlt,
  cardImageSrc,
  fallbackCardImageStage,
  initialCardImageStage,
  type CardImageStage,
} from "@/lib/marketplace/photo"
import type { MarketplaceCard } from "@/lib/marketplace/types"

function gbp(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—"
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value)
}

function pct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—"
  return `${value.toFixed(1)}%`
}

const STRATEGY_LABEL: Record<string, string> = {
  btl: "Buy to let",
  hmo: "HMO",
  brrrr: "BRRRR",
  flip: "Flip",
  sa: "Short stay",
  r2r: "Rent to rent",
  development: "Development",
}

export function DealCard({ deal }: { deal: MarketplaceCard }) {
  const advisor = useAdvisor()
  const pictureKey = `${deal.id}:${deal.image?.source ?? ""}:${deal.image?.url ?? ""}:${deal.image?.lat ?? ""}:${deal.image?.lng ?? ""}`
  const [stage, setStage] = useState<CardImageStage>(() => initialCardImageStage(deal))
  const [seenKey, setSeenKey] = useState(pictureKey)
  if (seenKey !== pictureKey) {
    setSeenKey(pictureKey)
    setStage(initialCardImageStage(deal))
  }
  const strategyLabel = STRATEGY_LABEL[deal.strategy] ?? deal.strategy
  const src = cardImageSrc(deal, stage)
  const chips = marketplaceFlagChips(deal)

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        <img
          src={src}
          alt={cardImageAlt(deal.areaLabel, strategyLabel, stage)}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setStage((current) => (current === "placeholder" ? current : fallbackCardImageStage(current)))}
        />
        {stage === "listing" && (
          <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
            Photo: listing agent
          </span>
        )}
        {stage === "streetview" && (
          <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
            © Google
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-base font-semibold text-foreground">{deal.areaLabel}</p>
            <p className="text-xs text-muted-foreground">{deal.postcodeDistrict}</p>
          </div>
          <span className="rounded-full border border-border px-2 py-0.5 text-xs text-foreground">
            {STRATEGY_LABEL[deal.strategy] ?? deal.strategy}
          </span>
        </div>
        <div className="flex items-end justify-between gap-3">
          <p className="text-lg font-semibold text-foreground">{gbp(deal.askingPrice)}</p>
          <p className={`rounded-md border px-2 py-1 text-sm font-semibold ${scoreLabelTone(deal.scoreLabel)}`}>
            {Math.round(deal.score)}% {deal.badge}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Cash ROI</dt>
            <dd className="text-sm font-medium text-foreground">{pct(deal.cashRoiPct)}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Cash flow</dt>
            <dd className="text-sm font-medium text-foreground">{gbp(deal.monthlyCashflow)}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">BMV</dt>
            <dd className="text-sm font-medium text-foreground">{pct(deal.bmvPct)}</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">{deal.summary}</p>
        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <li key={chip} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground">
                {chip}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto flex flex-wrap gap-2">
          <Link
            href={marketplaceAnalyseHref(deal)}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Analyse in full
          </Link>
          <button
            type="button"
            onClick={() => advisor.openAdvisor({ dealId: deal.id, dealSource: "marketplace_deals" })}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground"
          >
            Ask the advisor
          </button>
          <Link href={`/marketplace/${deal.id}`} className="rounded-md px-3 py-1.5 text-sm text-primary">
            Details
          </Link>
        </div>
        <DealFeedback
          targetType="marketplace_deal"
          targetId={deal.id}
          strategy={deal.strategy}
          methodologyVersion={deal.methodologyVersion}
          scoreTotal={deal.score}
        />
      </div>
    </article>
  )
}
