/**
 * Evidence (P3-01): where each key input on the results page came from.
 *
 * Pure builder: takes the form data, the engine results and whatever live
 * market data the page has loaded so far (each provider resolves, or
 * fails, independently) and returns one row per key input with its
 * source, date and, where comparables exist, sample size and range.
 *
 * A row is an "assumption" when nothing backs it: a form default the user
 * didn't change, an ARV marked as assumed, or a market cross-check whose
 * provider returned nothing. The confidence meter is the share of rows
 * that are not assumptions. It never changes the deal score.
 */
import type { CalculationResults, PropertyFormData } from "./types"
import type { DealPdfEvidence } from "./pdfEvidence"
import params from "./tax/params-2026-27.json"

export type EvidenceSource = "user" | "land_registry" | "listings" | "airroi" | "propertydata" | "assumption" | "official"

export interface Evidence {
  field: string
  label: string
  value: number | string | null
  /** How to show the value: money, percent or plain text. */
  unit: "gbp" | "gbp_pcm" | "gbp_night" | "pct" | "text"
  source: EvidenceSource
  /** ISO date (YYYY-MM-DD) the value is as of, or null when unknown. */
  asOf: string | null
  sampleSize?: number
  range?: { low: number; high: number }
  url?: string
  note?: string
}

/** Live market data the results page has loaded (all optional). */
export interface EvidenceContext {
  /** Listing the deal was imported from. */
  listing?: { price?: number; url?: string; source?: string } | null
  /** Sold + rental comparables summary (PropertyComparables). */
  comparables?: {
    avgSoldPrice: number | null
    soldCount: number
    estimatedRent: number | null
    rentRange: { low: number; high: number } | null
    soldSource?: string
  } | null
  /** Comparable lists lifted for the PDF (dates, ARV comps, rental count). */
  pdf?: DealPdfEvidence | null
  /** SA market data (AirROI) from SAComparables. */
  saMarket?: { adr: number | null; occupancyPct: number | null; activeListings: number | null } | null
  /** Analysis date (defaults to today). */
  today?: string
}

/** Form defaults that count as assumptions when left unchanged. */
export const FORM_DEFAULT_INTEREST_RATE = 5.5
export const FORM_DEFAULT_SA_OCCUPANCY = 65

const isoDate = (d: Date) => d.toISOString().slice(0, 10)

const latestDate = (dates: Array<string | undefined>): string | null => {
  const ok = dates.filter((d): d is string => !!d && !Number.isNaN(Date.parse(d))).sort()
  return ok.length ? isoDate(new Date(ok[ok.length - 1])) : null
}

type NationParams = { tax_name: string; residential: { source_url: string; effective_from: string; verified?: boolean } }

export function buildEvidence(
  data: PropertyFormData,
  results: CalculationResults,
  ctx: EvidenceContext = {},
): Evidence[] {
  const today = ctx.today ?? isoDate(new Date())
  const strategy = data.investmentType
  const rows: Evidence[] = []
  const comps = ctx.comparables ?? null
  const pdf = ctx.pdf ?? {}

  // ── Purchase price ────────────────────────────────────────────────
  const fromListing = !!ctx.listing?.price && ctx.listing.price === data.purchasePrice
  rows.push({
    field: "purchasePrice",
    label: "Purchase price",
    value: data.purchasePrice,
    unit: "gbp",
    source: fromListing ? "listings" : "user",
    asOf: today,
    ...(fromListing && ctx.listing?.url ? { url: ctx.listing.url } : {}),
    note: fromListing ? `Asking price from the ${listingName(ctx.listing?.source)} listing` : "Entered by you",
  })

  // ── Market value cross-check (sold comparables) ───────────────────
  if (strategy !== "r2sa") {
    const n = comps?.soldCount ?? 0
    const soldDates = (pdf.soldComps ?? []).map((c) => c.date)
    const prices = (pdf.soldComps ?? []).map((c) => c.price).filter((p) => p > 0)
    rows.push(
      comps?.avgSoldPrice && n > 0
        ? {
            field: "marketValue",
            label: "Market value (sold comparables)",
            value: comps.avgSoldPrice,
            unit: "gbp",
            source: comps.soldSource === "rightmove_sold" ? "listings" : "land_registry",
            asOf: latestDate(soldDates),
            sampleSize: n,
            ...(prices.length >= 2 ? { range: { low: Math.min(...prices), high: Math.max(...prices) } } : {}),
            note: comps.soldSource === "rightmove_sold" ? "Average of Rightmove sold listings nearby" : "Average of HM Land Registry sales nearby",
          }
        : missing("marketValue", "Market value (sold comparables)", "gbp", "No sold comparables loaded; the price isn't cross-checked"),
    )
  }

  // ── Rent / SA income ──────────────────────────────────────────────
  if (strategy === "r2sa") {
    const sa = ctx.saMarket ?? null
    const adrTyped = (data.saNightlyRate ?? 0) > 0
    rows.push({
      field: "saNightlyRate",
      label: "Nightly rate (ADR)",
      value: data.saNightlyRate ?? 0,
      unit: "gbp_night",
      source: adrTyped ? "user" : "assumption",
      asOf: today,
      note: adrTyped ? "Entered by you" : "Not entered; revenue may come from a monthly figure instead",
    })
    const occ = data.saOccupancyRate ?? FORM_DEFAULT_SA_OCCUPANCY
    rows.push({
      field: "saOccupancyRate",
      label: "Occupancy",
      value: occ,
      unit: "pct",
      source: occ === FORM_DEFAULT_SA_OCCUPANCY ? "assumption" : "user",
      asOf: today,
      note: occ === FORM_DEFAULT_SA_OCCUPANCY ? `Form default (${FORM_DEFAULT_SA_OCCUPANCY}%), not changed` : "Entered by you",
    })
    rows.push(
      sa?.adr
        ? {
            field: "saMarketAdr",
            label: "Market nightly rate (AirROI)",
            value: sa.adr,
            unit: "gbp_night",
            source: "airroi",
            asOf: today,
            ...(sa.activeListings ? { sampleSize: sa.activeListings } : {}),
            note: "Area average from AirROI short-let data",
          }
        : missing("saMarketAdr", "Market nightly rate (AirROI)", "gbp_night", "SA market data unavailable; nightly rate not cross-checked"),
    )
    rows.push(
      sa?.occupancyPct
        ? {
            field: "saMarketOccupancy",
            label: "Market occupancy (AirROI)",
            value: sa.occupancyPct,
            unit: "pct",
            source: "airroi",
            asOf: today,
            ...(sa.activeListings ? { sampleSize: sa.activeListings } : {}),
            note: "Area average from AirROI short-let data",
          }
        : missing("saMarketOccupancy", "Market occupancy (AirROI)", "pct", "SA market data unavailable; occupancy not cross-checked"),
    )
  } else if (strategy !== "flip" && strategy !== "development") {
    // The rent as entered (before voids), not the engine's effective income.
    const rent = strategy === "hmo" && results.hmoContractRentMonthly ? results.hmoContractRentMonthly : Number(data.monthlyRent) || 0
    rows.push({
      field: "monthlyRent",
      label: strategy === "hmo" ? "Rent (all rooms)" : "Monthly rent",
      value: rent,
      unit: "gbp_pcm",
      source: rent > 0 ? "user" : "assumption",
      asOf: today,
      note: rent > 0 ? (strategy === "hmo" ? `${data.roomCount ?? 0} rooms × £${data.avgRoomRate ?? 0}, entered by you` : "Entered by you") : "No rent entered",
    })
    const rs = pdf.rentalSummary
    rows.push(
      comps?.estimatedRent
        ? {
            field: "marketRent",
            label: "Market rent (listings)",
            value: comps.estimatedRent,
            unit: "gbp_pcm",
            source: "listings",
            asOf: today,
            ...(rs?.count ? { sampleSize: rs.count } : {}),
            ...(comps.rentRange ? { range: comps.rentRange } : {}),
            note: "Asking rents on live listings nearby",
          }
        : missing("marketRent", "Market rent (listings)", "gbp_pcm", "No rental comparables loaded; rent isn't cross-checked"),
    )
  }

  // ── ARV / end value ───────────────────────────────────────────────
  if (strategy === "brr" || strategy === "flip") {
    const arv = Number(data.arv) || 0
    const basis = data.arvBasis
    const arvComps = pdf.arvComps ?? []
    const assumed = arv <= 0 || basis === "assumed" || results.arvBasis === "assumed"
    const fromComps = !assumed && basis === "comparables" && arvComps.length > 0
    rows.push({
      field: "arv",
      label: "After-repair value (ARV)",
      value: arv > 0 ? arv : null,
      unit: "gbp",
      source: assumed ? "assumption" : fromComps ? (arvComps.every((c) => c.source === "land_registry") ? "land_registry" : "listings") : "user",
      asOf: fromComps ? latestDate(arvComps.map((c) => c.dateSold)) : today,
      ...(fromComps ? { sampleSize: arvComps.length } : {}),
      ...(fromComps && pdf.arvSummary?.low != null && pdf.arvSummary?.high != null
        ? { range: { low: pdf.arvSummary.low, high: pdf.arvSummary.high } }
        : {}),
      note: assumed
        ? "Assumed, not evidenced: check against sold comparables"
        : fromComps
          ? "Based on sold comparables"
          : basis === "surveyor"
            ? "Surveyor's valuation (entered by you)"
            : basis === "agent"
              ? "Agent's opinion (entered by you)"
              : "Entered by you",
    })
  }

  if (strategy === "development") {
    const gdv = results.development?.totalGDV ?? 0
    const arvComps = pdf.arvComps ?? []
    rows.push({
      field: "gdv",
      label: "Gross development value (GDV)",
      value: gdv > 0 ? gdv : null,
      unit: "gbp",
      source: gdv > 0 ? "user" : "assumption",
      asOf: today,
      ...(arvComps.length ? { sampleSize: arvComps.length } : {}),
      note: gdv > 0 ? "Unit sale prices entered by you" : "No unit sale prices entered",
    })
  }

  // ── Refurbishment ────────────────────────────────────────────────
  if (strategy !== "r2sa" && strategy !== "development") {
    rows.push({
      field: "refurbishmentBudget",
      label: "Refurbishment budget",
      value: data.refurbishmentBudget ?? 0,
      unit: "gbp",
      source: "user",
      asOf: today,
      note: (data.refurbishmentBudget ?? 0) > 0 ? "Entered by you" : "£0 entered",
    })
  }

  // ── Interest rate ────────────────────────────────────────────────
  if (data.purchaseType === "mortgage" || strategy === "brr") {
    const rate = Number(data.interestRate)
    const isDefault = rate === FORM_DEFAULT_INTEREST_RATE
    rows.push({
      field: "interestRate",
      label: "Mortgage interest rate",
      value: rate,
      unit: "pct",
      source: isDefault ? "assumption" : "user",
      asOf: today,
      note: isDefault ? `Form default (${FORM_DEFAULT_INTEREST_RATE}%), not changed; check a live quote` : "Entered by you",
    })
  }

  // ── Transaction tax rules ────────────────────────────────────────
  const nation = data.nation ?? "england"
  const np = (params as unknown as Record<string, NationParams>)[nation]
  rows.push({
    field: "transactionTaxRules",
    label: `${np?.tax_name ?? results.sdltTaxName ?? "SDLT"} rules`,
    value: (params as { rules_version: string }).rules_version,
    unit: "text",
    source: np?.residential?.verified === false ? "assumption" : "official",
    asOf: (params as { verified_on?: string }).verified_on ?? np?.residential?.effective_from ?? null,
    ...(np?.residential?.source_url ? { url: np.residential.source_url } : {}),
    note:
      np?.residential?.verified === false
        ? "Rates not yet verified against the official source"
        : `Rates from the official source, in force from ${np?.residential?.effective_from ?? "—"}`,
  })

  return rows
}

function missing(field: string, label: string, unit: Evidence["unit"], note: string): Evidence {
  return { field, label, value: null, unit, source: "assumption", asOf: null, note }
}

function listingName(source?: string): string {
  if (source === "rightmove") return "Rightmove"
  if (source === "onthemarket") return "OnTheMarket"
  return "property"
}

/** Share of evidence rows that are not assumptions (0–100). */
export function dataConfidence(evidence: Evidence[]): { pct: number; backed: number; total: number; level: "low" | "medium" | "high" } {
  const total = evidence.length
  const backed = evidence.filter((e) => e.source !== "assumption").length
  const pct = total ? Math.round((backed / total) * 100) : 0
  return { pct, backed, total, level: pct >= 75 ? "high" : pct >= 50 ? "medium" : "low" }
}

export const SOURCE_LABEL: Record<EvidenceSource, string> = {
  user: "You",
  land_registry: "HM Land Registry",
  listings: "Listings",
  airroi: "AirROI",
  propertydata: "PropertyData",
  assumption: "Assumption",
  official: "Official rates",
}
