/**
 * Nation for a postcode via postcodes.io `result.country` — never the
 * outward code (border postcodes such as TD15 or CH/SY/LD straddle nations).
 */
import type { Nation } from "./transactionTax"

const COUNTRY_TO_NATION: Record<string, Nation> = {
  England: "england",
  Scotland: "scotland",
  Wales: "wales",
  "Northern Ireland": "england", // SDLT covers Northern Ireland
}

const POSTCODE_RE = /^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/

export function normalisePostcode(postcode: string | null | undefined): string | null {
  const pc = (postcode ?? "").toUpperCase().replace(/\s+/g, "")
  return POSTCODE_RE.test(pc) ? pc : null
}

export function nationFromCountry(country: string | null | undefined): Nation | null {
  return (country && COUNTRY_TO_NATION[country]) || null
}

export const TAX_NAME_BY_NATION: Record<Nation, string> = {
  england: "SDLT",
  scotland: "LBTT",
  wales: "LTT",
}

const cache = new Map<string, Nation | null>()

/** Resolve via postcodes.io; null when the postcode is invalid or the lookup fails. */
export async function lookupNation(
  postcode: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Nation | null> {
  const pc = normalisePostcode(postcode)
  if (!pc) return null
  if (cache.has(pc)) return cache.get(pc) ?? null
  try {
    const res = await fetchImpl(`https://api.postcodes.io/postcodes/${pc}`)
    const nation = res.ok ? nationFromCountry((await res.json())?.result?.country) : null
    if (res.ok) cache.set(pc, nation)
    return nation
  } catch {
    return null
  }
}
