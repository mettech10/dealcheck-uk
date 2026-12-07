import { analyzerApiUrl } from "@/lib/mtd/config"

const LIST_PARAMS = ["strategy", "badge", "district", "minScore", "limit", "cursor"] as const

export function marketplaceUpstreamUrl(
  path: string,
  search: URLSearchParams | string = "",
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = typeof search === "string" ? new URLSearchParams(search) : search
  const kept = new URLSearchParams()
  for (const key of LIST_PARAMS) {
    const value = raw.get(key)
    if (value) kept.set(key, value)
  }
  const qs = kept.toString()
  const suffix = path.replace(/^\/+/, "")
  return `${analyzerApiUrl(env)}/v1/marketplace/${suffix}${qs ? `?${qs}` : ""}`
}

export function safeMarketplaceId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id)
}
