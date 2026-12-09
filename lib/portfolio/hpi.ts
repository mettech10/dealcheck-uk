/**
 * Index-linked value updates from the UK House Price Index (P3-10).
 *
 * Opt-in per property. The value moves with the local authority's UK HPI:
 *   value = value the user last set × HPI(latest) / HPI(month they set it)
 * Always computed from that base, never compounded month on month, and
 * only current_value changes; price, loan and rent are never touched.
 *
 * Source: HM Land Registry UK HPI linked data (Open Government Licence),
 * landregistry.data.gov.uk/data/ukhpi/region/{slug}/month/{yyyy-mm}.json.
 * Local authority comes from postcodes.io (admin_district). Anything that
 * can't be resolved means no update, never a guess.
 */

export const UKHPI_SOURCE = {
  label: "UK House Price Index (HM Land Registry, ONS)",
  url: "https://www.gov.uk/government/collections/uk-house-price-index-reports",
} as const

/** UK HPI is published about two months in arrears; look back this far. */
export const HPI_LOOKBACK_MONTHS = 4

export interface HpiPoint {
  /** "YYYY-MM" */
  month: string
  index: number
}

export interface HpiState {
  auto_value_update?: boolean | null
  current_value: number | string
  hpi_region?: string | null
  hpi_base_value?: number | string | null
  hpi_base_index?: number | string | null
  hpi_base_month?: string | null
  hpi_last_month?: string | null
}

export type HpiPlan =
  | { kind: "none"; reason: string }
  | { kind: "baseline"; patch: Record<string, unknown> }
  | { kind: "update"; patch: Record<string, unknown>; from: number; to: number }

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** base × latest / baseIndex, to the pound. */
export function indexLinkedValue(baseValue: number, baseIndex: number, latestIndex: number): number {
  if (!(baseValue > 0) || !(baseIndex > 0) || !(latestIndex > 0)) return Math.round(baseValue)
  return Math.round((baseValue * latestIndex) / baseIndex)
}

/**
 * What to do for one property given the latest HPI point for its area.
 * First run records the base (no value change); later runs apply a newer
 * month once.
 */
export function planHpiUpdate(p: HpiState, latest: HpiPoint | null, region: string | null, nowIso: string): HpiPlan {
  if (!p.auto_value_update) return { kind: "none", reason: "off" }
  if (!latest || !region) return { kind: "none", reason: "no_index" }
  const baseIndex = num(p.hpi_base_index)
  const baseValue = num(p.hpi_base_value) ?? num(p.current_value)
  // A new region (postcode changed) or no base yet: start again from today's value.
  if (baseIndex === null || !p.hpi_base_month || (p.hpi_region && p.hpi_region !== region)) {
    return {
      kind: "baseline",
      patch: {
        hpi_region: region,
        hpi_base_value: num(p.current_value),
        hpi_base_index: latest.index,
        hpi_base_month: latest.month,
        hpi_last_month: latest.month,
      },
    }
  }
  if (p.hpi_last_month && latest.month <= p.hpi_last_month) return { kind: "none", reason: "up_to_date" }
  if (baseValue === null || !(baseValue > 0)) return { kind: "none", reason: "no_base_value" }
  const to = indexLinkedValue(baseValue, baseIndex, latest.index)
  return {
    kind: "update",
    from: num(p.current_value) ?? 0,
    to,
    patch: {
      current_value: to,
      value_source: "hpi",
      value_updated_at: nowIso,
      hpi_last_month: latest.month,
    },
  }
}

/** Fields to reset when the user types a value or switches auto-update on. */
export function hpiResetPatch(): Record<string, unknown> {
  return {
    value_source: "user",
    hpi_base_value: null,
    hpi_base_index: null,
    hpi_base_month: null,
    hpi_last_month: null,
  }
}

/** Land Registry region slug from a postcodes.io admin_district name. */
export function hpiRegionSlug(adminDistrict: string | null | undefined): string | null {
  if (!adminDistrict) return null
  let name = adminDistrict.trim()
  // "Bristol, City of" → "City of Bristol"; "Herefordshire, County of" → "County of Herefordshire"
  const m = name.match(/^(.*),\s*(City|County) of$/i)
  if (m) name = `${m[2]} of ${m[1]}`
  if (/^westminster$/i.test(name)) name = "City of Westminster"
  const slug = name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug || null
}

/** "YYYY-MM" n months before the given date (UTC). */
export function monthsBack(d: Date, n: number): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1))
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`
}

/** Read housePriceIndex from a linked-data month resource; null if absent. */
export function parseHpiMonth(json: unknown, month: string): HpiPoint | null {
  const topic = (json as { result?: { primaryTopic?: Record<string, unknown> } } | null)?.result?.primaryTopic
  if (!topic) return null
  const raw = topic.housePriceIndex
  const value = Array.isArray(raw) ? raw[0] : raw
  const index = num(value)
  if (index === null || !(index > 0)) return null
  const ref = typeof topic.refMonth === "string" ? topic.refMonth.slice(0, 7) : month
  return { month: ref, index }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export interface HpiProvider {
  regionFor(postcode: string): Promise<string | null>
  latest(region: string): Promise<HpiPoint | null>
}

/** Live provider. Caches per instance, so one cron run looks each area up once. */
export function landRegistryHpi(fetchImpl: Fetch = fetch, now: () => Date = () => new Date()): HpiProvider {
  const regions = new Map<string, Promise<string | null>>()
  const latest = new Map<string, Promise<HpiPoint | null>>()
  const getJson = async (url: string) => {
    try {
      const r = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) })
      return r.ok ? await r.json() : null
    } catch {
      return null
    }
  }
  return {
    regionFor(postcode) {
      const pc = postcode.replace(/\s+/g, "").toUpperCase()
      if (!regions.has(pc)) {
        regions.set(
          pc,
          getJson(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`).then((j) =>
            hpiRegionSlug((j as { result?: { admin_district?: string } } | null)?.result?.admin_district),
          ),
        )
      }
      return regions.get(pc)!
    },
    latest(region) {
      if (!latest.has(region)) {
        latest.set(
          region,
          (async () => {
            for (let back = 1; back <= HPI_LOOKBACK_MONTHS; back++) {
              const month = monthsBack(now(), back)
              const j = await getJson(
                `https://landregistry.data.gov.uk/data/ukhpi/region/${encodeURIComponent(region)}/month/${month}.json`,
              )
              const point = parseHpiMonth(j, month)
              if (point) return point
            }
            return null
          })(),
        )
      }
      return latest.get(region)!
    },
  }
}
