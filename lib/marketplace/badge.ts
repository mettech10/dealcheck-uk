import type { MarketplaceBadge, MarketplaceCard } from "./types"

/** Maps score labels onto the marketplace badge. Display only. */
export function badgeFromScoreLabel(label: string): MarketplaceBadge {
  if (label === "Exceptional" || label === "Good Deal") return "Good"
  if (label === "Fair Deal") return "Fair"
  return "Poor"
}

/** Colours follow bandFromTotal: teal, green, amber, orange, red. */
export function scoreLabelTone(label: string): string {
  switch (label) {
    case "Exceptional":
      return "border-teal-500/40 bg-teal-500/15 text-teal-800 dark:text-teal-300"
    case "Good Deal":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
    case "Fair Deal":
      return "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
    case "Marginal":
      return "border-orange-500/40 bg-orange-500/15 text-orange-900 dark:text-orange-200"
    default:
      return "border-red-500/40 bg-red-500/15 text-red-800 dark:text-red-300"
  }
}

const STRATEGIES = new Set(["btl", "hmo", "brrrr", "flip", "sa", "r2r", "development"])

export function placeholderForStrategy(strategy: string): string {
  const key = STRATEGIES.has(strategy) ? strategy : "btl"
  return `/marketplace/placeholder-${key}.svg`
}

export function marketplaceFlagChips(deal: Pick<MarketplaceCard, "flags" | "compConfidence">): string[] {
  const chips: string[] = []
  const blob = (deal.flags ?? [])
    .map((flag) => `${flag.code} ${flag.message}`)
    .join(" ")
    .toLowerCase()
  if (blob.includes("article")) chips.push("Article 4")
  if (blob.includes("licen")) chips.push("Licence needed")
  if (deal.compConfidence === "low" || deal.compConfidence === "none") chips.push("Low comp confidence")
  return chips
}

export function canViewMarketplace(disclaimerStatus: string | null | undefined, isAdmin: boolean): boolean {
  if (disclaimerStatus === "approved") return true
  return isAdmin
}
