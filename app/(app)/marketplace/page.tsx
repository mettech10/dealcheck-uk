import { notFound } from "next/navigation"
import { MarketplaceBrowser } from "@/components/marketplace/marketplace-browser"
import { isAdminEmail } from "@/lib/admin"
import { getComplianceAuth } from "@/lib/compliance/session"
import { canViewMarketplace } from "@/lib/marketplace/badge"
import { isMarketplaceServerEnabled } from "@/lib/marketplace/flag"
import type { MarketplaceListResponse } from "@/lib/marketplace/types"
import { marketplaceUpstreamUrl } from "@/lib/marketplace/upstream"

export const dynamic = "force-dynamic"

export default async function MarketplacePage() {
  if (!isMarketplaceServerEnabled()) notFound()
  const auth = await getComplianceAuth()
  if (auth.status !== "signed_in") notFound()
  const admin = isAdminEmail(auth.email)

  let body: MarketplaceListResponse
  try {
    const upstream = await fetch(marketplaceUpstreamUrl("deals", "limit=20"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${auth.accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (upstream.status === 404) notFound()
    if (!upstream.ok) {
      if (!admin) notFound()
      return (
        <div className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="text-2xl font-semibold">Available deals</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Marketplace is unavailable, please try again shortly.
          </p>
        </div>
      )
    }
    body = (await upstream.json()) as MarketplaceListResponse
  } catch {
    if (!admin) notFound()
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Available deals</h1>
        <p className="mt-3 text-sm text-muted-foreground">Marketplace is unavailable, please try again shortly.</p>
      </div>
    )
  }

  const preview = body.disclaimer?.status !== "approved"
  if (!canViewMarketplace(body.disclaimer?.status, admin)) notFound()

  return (
    <MarketplaceBrowser
      initialDeals={body.deals ?? []}
      initialCursor={body.nextCursor ?? null}
      disclaimer={body.disclaimer ?? { status: "pending_legal", text: null }}
      preview={preview && admin}
    />
  )
}
