/**
 * SpareRoom room listings from the public area pages.
 *
 * Reads only `/flatshare/<district>` and `/flatshare/<district>/pageN`. Those
 * pages are allowed by SpareRoom's robots.txt for all bots. The old backend
 * scraper drove `search.pl?action=search` and `search_id=` result pages, which
 * robots.txt disallows, so this module never builds or fetches those URLs
 * (`isAllowedAreaUrl` guards every request).
 *
 * The area page lists rooms in that postcode district, each card carrying
 * `data-listing-*` attributes plus a price line ("£695 pcm", "£190 - £199 pw").
 * A plain request is tried first; Bright Data's Scraping Browser is the
 * fallback if SpareRoom refuses the server's IP.
 */

import { connectBrightData, newBrightDataContext, closeBrightData } from "./brightdata-browser"

export const SPAREROOM_ORIGIN = "https://www.spareroom.co.uk"
/** At most this many area pages per lookup: about 10 rooms a page. */
export const SPAREROOM_MAX_PAGES = 2

export interface SpareRoomRoom {
  id: string
  title: string
  /** Monthly rent; the midpoint when the ad gives a range. */
  rentPcm: number
  rentPcmMin: number
  rentPcmMax: number
  /** As SpareRoom words it: "Double room", "Single + double", "2 doubles". */
  roomType: string
  billsIncluded: boolean | null
  /** "Rusholme (M14)" style, from the neighbourhood and district. */
  area: string
  postcodeDistrict: string
  roomsInProperty: number | null
  propertyType: string
  availableNow: boolean
  daysOld: number | null
  listingUrl: string
  imageUrl: string
  distanceKm: null
  source: "spareroom"
}

const DISTRICT_RE = /^[A-Z]{1,2}\d[A-Z\d]?$/

export function districtOf(postcode: string): string | null {
  const d = String(postcode || "").trim().toUpperCase().split(/\s+/)[0] ?? ""
  return DISTRICT_RE.test(d) ? d : null
}

export function areaUrl(district: string, page = 1): string {
  const d = district.toLowerCase()
  return page > 1 ? `${SPAREROOM_ORIGIN}/flatshare/${d}/page${page}` : `${SPAREROOM_ORIGIN}/flatshare/${d}`
}

/** True only for the robots-allowed area pages this module may fetch. */
export function isAllowedAreaUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (
      u.origin === SPAREROOM_ORIGIN &&
      u.search === "" &&
      /^\/flatshare\/[a-z]{1,2}\d[a-z\d]?(\/page\d{1,2})?$/.test(u.pathname)
    )
  } catch {
    return false
  }
}

// ── Parsing ───────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&pound;": "£",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
}

function decode(s: string): string {
  return s
    .replace(/&(amp|pound|quot|#39|apos|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

function text(html: string): string {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

function attr(card: string, name: string): string {
  const m = card.match(new RegExp(`\\s${name}="([^"]*)"`))
  return m ? decode(m[1]).trim() : ""
}

/** "£190 - £199 pw" → monthly {min, max}; "£1,175 pcm" → {1175, 1175}. */
export function parseRent(priceText: string): { min: number; max: number } | null {
  const amounts = [...priceText.matchAll(/£\s*([\d,]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, "")))
  if (amounts.length === 0 || amounts.some((n) => !Number.isFinite(n) || n <= 0)) return null
  const weekly = /\bpw\b|per week/i.test(priceText)
  const toMonthly = (n: number) => Math.round(weekly ? (n * 52) / 12 : n)
  const min = toMonthly(Math.min(...amounts))
  const max = toMonthly(Math.max(...amounts))
  return { min, max }
}

/** Whole flats and houses also appear on room pages; they aren't room rents. */
function isWholeProperty(roomText: string): boolean {
  return /\b\d+\s*bed\s+(house|flat|property|apartment)\b|\bstudio\b|\bwhole\b/i.test(roomText)
}

function absolute(url: string): string {
  if (!url) return ""
  if (url.startsWith("//")) return `https:${url}`
  if (url.startsWith("/")) return `${SPAREROOM_ORIGIN}${url}`
  return url
}

/**
 * Parse one area page. Keeps offered rooms in `district` only, which drops the
 * paid "featured" ads SpareRoom mixes in from other areas.
 */
export function parseAreaPage(html: string, district: string): SpareRoomRoom[] {
  const want = district.toUpperCase()
  const out: SpareRoomRoom[] = []
  const blocks = html.split(/<li class="listing-result"/).slice(1)

  for (const raw of blocks) {
    const card = raw.split(/<\/li>/)[0]
    const id = attr(card, "data-listing-id")
    if (!id) continue
    if (attr(card, "data-listing-type") !== "offered") continue
    const cardDistrict = attr(card, "data-listing-postcode").toUpperCase()
    if (cardDistrict !== want) continue

    const priceHtml = card.match(/class="listing-card__price"[^>]*>([\s\S]*?)<\/(?:p|div)>/)?.[1] ?? ""
    const rent = parseRent(text(priceHtml.split(/<span class="listing-card__bills/)[0]))
    if (!rent) continue

    const roomText = text(card.match(/class="listing-card__room\s[^"]*"[^>]*>([\s\S]*?)<\//)?.[1] ?? "")
    if (isWholeProperty(roomText)) continue

    const neighbourhood = attr(card, "data-listing-neighbourhood")
    const rooms = Number(attr(card, "data-listing-rooms-in-property"))
    const days = Number(attr(card, "data-listing-days-old"))
    const href = attr(card, "data-listing-url")
    // Featured ads link through a click tracker; send people to the ad itself.
    const listingUrl = /^\/flatshare\/[^?]+\/\d+$/.test(href)
      ? absolute(href)
      : `${SPAREROOM_ORIGIN}/flatshare/flatshare_detail.pl?flatshare_id=${encodeURIComponent(id)}`
    // The room photo, never the advertiser's profile picture (user-photo__image).
    const img =
      card.match(/<img[^>]*?\ssrc=["']((?:https?:)?\/\/photos\d*\.spareroom\.co\.uk\/images\/flatshare\/listings\/(?!square\/)[^"']+)["']/)?.[1] ?? ""

    out.push({
      id,
      title: attr(card, "data-listing-title") || "Room to rent",
      rentPcm: Math.round((rent.min + rent.max) / 2),
      rentPcmMin: rent.min,
      rentPcmMax: rent.max,
      roomType: roomText || "Room",
      billsIncluded: priceHtml ? /listing-card__bills-included/.test(priceHtml) : null,
      area: neighbourhood ? `${neighbourhood} (${cardDistrict})` : cardDistrict,
      postcodeDistrict: cardDistrict,
      roomsInProperty: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      propertyType: attr(card, "data-listing-property-type"),
      availableNow: attr(card, "data-listing-available-now") === "1",
      daysOld: Number.isFinite(days) && attr(card, "data-listing-days-old") !== "" ? days : null,
      listingUrl,
      imageUrl: absolute(decode(img)),
      distanceKm: null,
      source: "spareroom",
    })
  }
  return out
}

export function hasNextPage(html: string, district: string, page: number): boolean {
  return html.includes(`href="/flatshare/${district.toLowerCase()}/page${page + 1}"`)
}

// ── Fetching ──────────────────────────────────────────────────────────────

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "en-GB,en;q=0.9",
}

/** A real results page always has the listing markup or the "no rooms" text. */
function looksLikeAreaPage(html: string): boolean {
  return /class="listing-result"|listing-results|No rooms (?:found|available)/i.test(html) && /SpareRoom/.test(html)
}

async function fetchPlain(url: string): Promise<string | null> {
  if (!isAllowedAreaUrl(url)) return null
  try {
    const res = await fetch(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(15000) })
    if (!res.ok) {
      console.warn("[SpareRoom] plain fetch", res.status, url)
      return null
    }
    // A redirect off the area page (e.g. to a search_id URL) is not ours to read.
    if (!isAllowedAreaUrl(res.url)) return null
    const html = await res.text()
    return looksLikeAreaPage(html) ? html : null
  } catch (err) {
    console.warn("[SpareRoom] plain fetch failed", url, err instanceof Error ? err.message : err)
    return null
  }
}

async function fetchViaBrightData(urls: string[]): Promise<Map<string, string>> {
  const pages = new Map<string, string>()
  const browser = await connectBrightData()
  if (!browser) return pages
  try {
    const context = await newBrightDataContext(browser)
    const page = await context.newPage()
    for (const url of urls) {
      if (!isAllowedAreaUrl(url)) continue
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 })
      if (!isAllowedAreaUrl(page.url())) break
      const html = await page.content()
      if (!looksLikeAreaPage(html)) break
      pages.set(url, html)
    }
  } catch (err) {
    console.warn("[SpareRoom] Bright Data fetch failed", err instanceof Error ? err.message : err)
  } finally {
    await closeBrightData(browser)
  }
  return pages
}

export interface AreaScrape {
  district: string
  rooms: SpareRoomRoom[]
  via: "plain" | "brightdata" | "none"
}

/** Rooms advertised in the postcode district, newest first as SpareRoom lists them. */
export async function scrapeSpareRoomArea(postcode: string, maxResults = 20): Promise<AreaScrape | null> {
  const district = districtOf(postcode)
  if (!district) return null

  const rooms: SpareRoomRoom[] = []
  const seen = new Set<string>()
  const add = (list: SpareRoomRoom[]) => {
    for (const r of list) if (!seen.has(r.id)) (seen.add(r.id), rooms.push(r))
  }

  let via: AreaScrape["via"] = "none"
  for (let page = 1; page <= SPAREROOM_MAX_PAGES && rooms.length < maxResults; page++) {
    const html = await fetchPlain(areaUrl(district, page))
    if (!html) break
    via = "plain"
    add(parseAreaPage(html, district))
    if (!hasNextPage(html, district, page)) break
  }

  if (via === "none") {
    const urls = Array.from({ length: SPAREROOM_MAX_PAGES }, (_, i) => areaUrl(district, i + 1))
    const pages = await fetchViaBrightData(urls)
    for (const html of pages.values()) add(parseAreaPage(html, district))
    if (pages.size > 0) via = "brightdata"
  }

  console.log("[SpareRoom] area", district, "via", via, "rooms", rooms.length)
  return { district, rooms: rooms.slice(0, maxResults), via }
}
