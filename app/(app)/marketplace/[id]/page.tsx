import Link from "next/link"
import { notFound } from "next/navigation"
import { EngineChecksPanel } from "@/components/analyse/engine-checks"
import { DealCard } from "@/components/marketplace/deal-card"
import { LegalDisclaimer, PreviewBanner } from "@/components/marketplace/legal-disclaimer"
import { isAdminEmail } from "@/lib/admin"
import { getComplianceAuth } from "@/lib/compliance/session"
import { canViewMarketplace } from "@/lib/marketplace/badge"
import { isMarketplaceServerEnabled } from "@/lib/marketplace/flag"
import type { MarketplaceDetailResponse } from "@/lib/marketplace/types"
import { marketplaceUpstreamUrl, safeMarketplaceId } from "@/lib/marketplace/upstream"
import type { EngineAnalysis } from "@/lib/engine/types"
import type { CalculationResults } from "@/lib/types"
import type { ScoreResult } from "@/lib/dealScoring"

export const dynamic = "force-dynamic"

export default async function MarketplaceDealPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isMarketplaceServerEnabled()) notFound()
  const { id } = await params
  if (!safeMarketplaceId(id)) notFound()
  const auth = await getComplianceAuth()
  if (auth.status !== "signed_in") notFound()
  const admin = isAdminEmail(auth.email)

  let body: MarketplaceDetailResponse
  try {
    const upstream = await fetch(marketplaceUpstreamUrl(`deals/${id}`), {
      headers: { Accept: "application/json", Authorization: `Bearer ${auth.accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (upstream.status === 404) notFound()
    if (!upstream.ok) notFound()
    body = (await upstream.json()) as MarketplaceDetailResponse
  } catch {
    notFound()
  }

  if (!body?.deal || !canViewMarketplace(body.disclaimer?.status, admin)) notFound()
  const preview = body.disclaimer?.status !== "approved" && admin
  const deal = body.deal
  const analysis = {
    source: "flask",
    methodologyVersion: deal.methodologyVersion,
    results: {} as CalculationResults,
    score: {
      total: deal.score,
      label: deal.scoreLabel,
      colour: "amber",
      categories: [],
      warnings: [],
      criticalFlags: [],
    } as ScoreResult,
    checks: deal.checks,
    assumptions: deal.assumptions,
    flags: deal.flags,
  } as EngineAnalysis

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <Link href="/marketplace" className="text-sm text-primary">
        Available deals
      </Link>
      {preview && <PreviewBanner />}
      <LegalDisclaimer disclaimer={body.disclaimer} />
      <DealCard deal={deal} />
      <EngineChecksPanel analysis={analysis} />
    </div>
  )
}
