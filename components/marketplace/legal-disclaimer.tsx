import type { MarketplaceDisclaimer } from "@/lib/marketplace/types"

export function LegalDisclaimer({ disclaimer }: { disclaimer: MarketplaceDisclaimer }) {
  if (disclaimer.status !== "approved" || !disclaimer.text) return null
  return (
    <aside className="rounded-lg border border-border/70 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
      {disclaimer.text}
    </aside>
  )
}

export function PreviewBanner() {
  return (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-900 dark:text-amber-200">
      Preview: disclaimer pending legal review
    </p>
  )
}
