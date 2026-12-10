/**
 * Investor-pack content for the Deal Package PDF (P3-11). Pure.
 *
 * Builds the rows for the Assumptions, Evidence & sources, Sensitivities
 * and Rules versions pages as plain data, so tests can check them without
 * rendering, and every figure comes from the same engine as the results
 * page (sensitivities re-run calculateAll; nothing is approximated).
 */

import { calculateAll } from "@/lib/calculations"
import { bandFromTotal, verdictFromScore, VERDICT_THRESHOLDS } from "@/lib/score-bands"
import { ICR_RULES_VERSION, ICR_SOURCE_URL } from "@/lib/lending/icr"
import icrParams from "@/lib/lending/icr-params.json"
import taxParams from "@/lib/tax/params-2026-27.json"
import { UK_PERSONAL_TAX_2026_27 } from "@/lib/params/uk-personal-tax"
import type { BackendResults, CalculationResults, PropertyFormData } from "@/lib/types"
import type { DealPdfEvidence } from "@/lib/pdfEvidence"

// ── Formatting ──────────────────────────────────────────────────────────

const money = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `£${Math.round(n).toLocaleString("en-GB")}`
const signed = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : "-"}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`
const pctv = (n: number | null | undefined, dp = 1) =>
  n == null || !Number.isFinite(n) ? "—" : `${n.toFixed(dp)}%`

/** "9 December 2026" (and ", 14:05") in UK time, whatever the server's zone. */
export function londonDate(iso: string, withTime = false): string {
  const d = new Date(iso)
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })
  if (!withTime) return date
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })
  return `${date}, ${time} UK time`
}

/** Cover badge from the one score scale. */
export function coverBand(score: number): { label: string; verdict: string; text: string } {
  const { label } = bandFromTotal(score)
  const verdict = verdictFromScore(score)
  return { label, verdict, text: `${label} · ${verdict}` }
}

export const SCORE_SCALE_NOTE = `PROCEED ${VERDICT_THRESHOLDS.PROCEED}+ · REVIEW ${VERDICT_THRESHOLDS.REVIEW}–${VERDICT_THRESHOLDS.PROCEED - 1} · AVOID below ${VERDICT_THRESHOLDS.REVIEW}`

/**
 * Short label for a source URL ("gov.uk · residential property rates"),
 * shown as a clickable link, so a long URL never gets hyphenated in print.
 */
export function sourceLabel(url: string): string {
  if (!/^https?:\/\//.test(url)) return url
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, "")
    const last = u.pathname.split("/").filter(Boolean).pop() ?? ""
    const words = last.replace(/[-_]+/g, " ").replace(/\.\w+$/, "").trim()
    return words ? `${host} · ${words}` : host
  } catch {
    return url
  }
}

// ── Assumptions ─────────────────────────────────────────────────────────

export interface AssumptionRow {
  group: string
  label: string
  value: string
  /** "entered" = typed or confirmed in the form; "default" = the engine filled it in. */
  basis: "entered" | "default"
}

type Fmt = "money" | "pct" | "num" | "text" | "months" | "weeks" | "years"
interface Field {
  key: keyof PropertyFormData
  label: string
  fmt: Fmt
  /** What the engine uses when the field is blank. Omit = row skipped when blank. */
  engineDefault?: string | number
}

const fmtValue = (v: unknown, fmt: Fmt): string => {
  if (typeof v === "boolean") return v ? "Yes" : "No"
  const n = Number(v)
  switch (fmt) {
    case "money": return money(n)
    case "pct": return `${n}%`
    case "months": return `${n} month${n === 1 ? "" : "s"}`
    case "weeks": return `${n} week${n === 1 ? "" : "s"}`
    case "years": return `${n} year${n === 1 ? "" : "s"}`
    case "num": return String(n)
    default: return String(v).replace(/-/g, " ")
  }
}

const blank = (v: unknown) => v === undefined || v === null || v === "" || (typeof v === "number" && Number.isNaN(v))

const COMMON: Array<[string, Field[]]> = [
  ["Property", [
    { key: "purchasePrice", label: "Purchase price", fmt: "money" },
    { key: "propertyTypeDetail", label: "Property type", fmt: "text" },
    { key: "tenureType", label: "Tenure", fmt: "text" },
    { key: "bedrooms", label: "Bedrooms", fmt: "num" },
    { key: "condition", label: "Condition", fmt: "text" },
    { key: "epcBand", label: "EPC band", fmt: "text" },
    { key: "nation", label: "Nation (transaction tax)", fmt: "text", engineDefault: "england" },
    { key: "buyerType", label: "Buyer type", fmt: "text" },
    { key: "purchaser", label: "Purchaser", fmt: "text", engineDefault: "individual" },
  ]],
  ["Purchase costs", [
    { key: "legalFees", label: "Legal fees", fmt: "money" },
    { key: "surveyCosts", label: "Survey", fmt: "money" },
    { key: "refurbishmentBudget", label: "Refurbishment budget", fmt: "money" },
  ]],
]

const FINANCE: Field[] = [
  { key: "purchaseType", label: "Purchase method", fmt: "text" },
  { key: "depositPercentage", label: "Deposit", fmt: "pct" },
  { key: "interestRate", label: "Interest rate", fmt: "pct" },
  { key: "mortgageTerm", label: "Mortgage term", fmt: "years" },
  { key: "mortgageType", label: "Mortgage type", fmt: "text" },
  { key: "mortgageFixYears", label: "Fix length", fmt: "text" },
]

const LETTING: Field[] = [
  { key: "monthlyRent", label: "Monthly rent", fmt: "money" },
  { key: "voidWeeks", label: "Voids per year", fmt: "weeks", engineDefault: 0 },
  { key: "managementFeePercent", label: "Management fee", fmt: "pct", engineDefault: 0 },
  { key: "maintenancePercent", label: "Maintenance (% of rent)", fmt: "pct" },
  { key: "insurance", label: "Insurance (per year)", fmt: "money", engineDefault: 0 },
  { key: "groundRent", label: "Ground rent / service charge (per year)", fmt: "money", engineDefault: 0 },
  { key: "bills", label: "Bills (per month)", fmt: "money", engineDefault: 0 },
  { key: "annualRentIncrease", label: "Rent growth", fmt: "pct", engineDefault: 2 },
  { key: "capitalGrowthRate", label: "Capital growth", fmt: "pct", engineDefault: 4 },
]

const BY_STRATEGY: Record<string, Array<[string, Field[]]>> = {
  btl: [["Finance", FINANCE], ["Letting", LETTING]],
  hmo: [
    ["Finance", FINANCE],
    ["HMO", [
      { key: "roomCount", label: "Lettable rooms", fmt: "num" },
      { key: "avgRoomRate", label: "Average room rent (per month)", fmt: "money" },
      { key: "hmoRoomVoidWeeks", label: "Voids per room per year", fmt: "weeks" },
      { key: "hmoLicenceCost", label: "HMO licence fee", fmt: "money", engineDefault: 0 },
      { key: "hmoLicenceTermYears", label: "Licence term", fmt: "years", engineDefault: 5 },
    ]],
    ["Letting", LETTING],
  ],
  brr: [
    ["Finance", [...FINANCE,
      { key: "bridgingLTV", label: "Bridging LTV", fmt: "pct" },
      { key: "bridgingMonthlyRate", label: "Bridging rate (per month)", fmt: "pct" },
      { key: "bridgingTermMonths", label: "Bridging term", fmt: "months" },
    ]],
    ["Refurb and refinance", [
      { key: "arv", label: "After-repair value (ARV)", fmt: "money" },
      { key: "arvBasis", label: "ARV basis", fmt: "text", engineDefault: "not stated" },
      { key: "refurbContingencyPercent", label: "Refurb contingency", fmt: "pct", engineDefault: 10 },
      { key: "refurbHoldingMonths", label: "Refurb period", fmt: "months" },
      { key: "refurbHoldingCostPerMonth", label: "Holding cost (per month)", fmt: "money" },
      { key: "refinanceLTV", label: "Refinance LTV", fmt: "pct" },
      { key: "refinanceRate", label: "Refinance rate", fmt: "pct" },
      { key: "refinanceFixYears", label: "Refinance fix length", fmt: "text" },
      { key: "refinanceTermYears", label: "Refinance term", fmt: "years" },
    ]],
    ["Letting", LETTING],
  ],
  flip: [
    ["Finance", [...FINANCE,
      { key: "bridgingLTV", label: "Bridging LTV", fmt: "pct" },
      { key: "bridgingMonthlyRate", label: "Bridging rate (per month)", fmt: "pct" },
    ]],
    ["Resale", [
      { key: "arv", label: "Resale value (ARV)", fmt: "money" },
      { key: "arvBasis", label: "ARV basis", fmt: "text", engineDefault: "not stated" },
      { key: "refurbContingencyPercent", label: "Refurb contingency", fmt: "pct", engineDefault: 10 },
      { key: "flipHoldingMonths", label: "Holding period", fmt: "months", engineDefault: 6 },
      { key: "flipSaleMonths", label: "Time to sell", fmt: "months", engineDefault: 3 },
      { key: "flipAgentFeePercent", label: "Selling agent fee", fmt: "pct" },
      { key: "flipSaleLegalFees", label: "Sale legal fees", fmt: "money" },
      { key: "flipOwnershipStructure", label: "Ownership", fmt: "text", engineDefault: "individual" },
      { key: "flipTaxBand", label: "Tax band", fmt: "text", engineDefault: "higher" },
    ]],
  ],
  r2sa: [
    ["Serviced accommodation", [
      { key: "saOwnershipType", label: "Model", fmt: "text" },
      { key: "saNightlyRate", label: "Nightly rate", fmt: "money" },
      { key: "saOccupancyRate", label: "Occupancy", fmt: "pct" },
      { key: "saPlatformFeePercent", label: "Platform fee", fmt: "pct" },
      { key: "saCleaningCostPerStay", label: "Cleaning per stay", fmt: "money" },
      { key: "saAvgStayLengthNights", label: "Average stay (nights)", fmt: "num" },
      { key: "saMonthlyLease", label: "Lease (per month)", fmt: "money" },
      { key: "saUtilitiesMonthly", label: "Utilities (per month)", fmt: "money" },
      { key: "saInsuranceAnnual", label: "Insurance (per year)", fmt: "money" },
      { key: "saManagementFeePercent", label: "Management fee", fmt: "pct", engineDefault: 0 },
      { key: "saMaintenancePercent", label: "Maintenance (% of revenue)", fmt: "pct" },
      { key: "saSetupCosts", label: "Set-up costs", fmt: "money" },
    ]],
  ],
  development: [
    ["Construction", [
      { key: "devBuildCostPerM2", label: "Build cost per m²", fmt: "money" },
      { key: "devAbnormals", label: "Abnormals", fmt: "money", engineDefault: 0 },
      { key: "devContingencyPercent", label: "Contingency", fmt: "pct", engineDefault: 0 },
      { key: "devCILRatePerM2", label: "CIL rate per m²", fmt: "money", engineDefault: 0 },
      { key: "devS106PerUnit", label: "Section 106 per unit", fmt: "money", engineDefault: 0 },
      { key: "devAffordableHousingPercent", label: "Affordable housing", fmt: "pct", engineDefault: 0 },
    ]],
    ["Finance and sales", [
      { key: "devFinanceLTC", label: "Loan to cost", fmt: "pct", engineDefault: 0 },
      { key: "devFinanceRate", label: "Finance rate", fmt: "pct", engineDefault: 0 },
      { key: "devFinanceTermMonths", label: "Facility term", fmt: "months", engineDefault: 0 },
      { key: "devFinanceArrangementFeePercent", label: "Arrangement fee", fmt: "pct", engineDefault: 0 },
      { key: "devFinanceExitFeePercent", label: "Exit fee", fmt: "pct", engineDefault: 0 },
      { key: "devSalesAgentPercent", label: "Sales agent fee", fmt: "pct", engineDefault: 0 },
      { key: "devSalesPeriodMonths", label: "Sales period", fmt: "months" },
    ]],
  ],
}

export function assumptionRows(data: PropertyFormData): AssumptionRow[] {
  const groups = [...COMMON, ...(BY_STRATEGY[data.investmentType] ?? BY_STRATEGY.btl)]
  const rows: AssumptionRow[] = []
  for (const [group, fields] of groups) {
    for (const f of fields) {
      const v = data[f.key]
      if (blank(v)) {
        if (f.engineDefault === undefined) continue
        rows.push({ group, label: f.label, value: fmtValue(f.engineDefault, f.fmt), basis: "default" })
      } else {
        rows.push({ group, label: f.label, value: fmtValue(v, f.fmt), basis: "entered" })
      }
    }
  }
  if (data.investmentType === "development") {
    for (const u of data.devUnitMix ?? []) {
      rows.push({
        group: "Unit mix",
        label: `${u.numberOfUnits} × ${String(u.unitType).replace(/-/g, " ")}`,
        value: `${u.avgSizeM2} m² · ${money(Number(u.salePricePerUnit))} each`,
        basis: "entered",
      })
    }
  }
  return rows
}

// ── Sensitivities (full recalculation) ──────────────────────────────────

export interface SensitivityRow {
  scenario: string
  value: number
  display: string
  change: string
}

export interface SensitivityTable {
  metric: string
  rows: SensitivityRow[]
}

type Metric = { label: string; read: (r: CalculationResults) => number | null | undefined; fmt: (n: number) => string }

function metricFor(data: PropertyFormData): Metric {
  switch (data.investmentType) {
    case "flip":
      return { label: "Net profit (pre-tax)", read: (r) => r.flipNetProfit, fmt: signed }
    case "development":
      return { label: "Development profit", read: (r) => r.development?.grossProfit, fmt: signed }
    case "brr":
      return { label: "Money left in after refinance", read: (r) => r.moneyLeftInDeal, fmt: money }
    case "r2sa":
      return { label: "Monthly profit", read: (r) => r.monthlyCashFlow, fmt: signed }
    default:
      return { label: "Monthly cash flow", read: (r) => r.monthlyCashFlow, fmt: signed }
  }
}

function scenariosFor(data: PropertyFormData): Array<[string, PropertyFormData]> {
  const t = data.investmentType
  const out: Array<[string, PropertyFormData]> = []
  const scale = <K extends keyof PropertyFormData>(k: K, f: number) => ({ ...data, [k]: (Number(data[k]) || 0) * f }) as PropertyFormData
  if (t === "development") {
    const mix = (f: number) => ({ ...data, devUnitMix: (data.devUnitMix ?? []).map((u) => ({ ...u, salePricePerUnit: (Number(u.salePricePerUnit) || 0) * f })) })
    out.push(["GDV -10%", mix(0.9)])
    out.push(["Build cost +10%", { ...data, devBuildCostPerM2: (Number(data.devBuildCostPerM2) || 0) * 1.1, devAbnormals: (Number(data.devAbnormals) || 0) * 1.1 }])
    out.push(["Finance rate +2pp", { ...data, devFinanceRate: (Number(data.devFinanceRate) || 0) + 2 }])
    return out
  }
  if (t === "flip") {
    out.push(["Resale value -10%", scale("arv", 0.9)])
    out.push(["Refurb +25%", scale("refurbishmentBudget", 1.25)])
    out.push(["Takes 3 months longer", { ...data, flipHoldingMonths: (Number(data.flipHoldingMonths) || 6) + 3 }])
    return out
  }
  if (t === "r2sa") {
    out.push(["Occupancy -10 points", { ...data, saOccupancyRate: Math.max(0, (Number(data.saOccupancyRate) || 0) - 10) }])
    out.push(["Nightly rate -10%", scale("saNightlyRate", 0.9)])
    return out
  }
  if (data.purchaseType !== "cash") {
    out.push(["Interest rate +1pp", { ...data, interestRate: (Number(data.interestRate) || 0) + 1 }])
    out.push(["Interest rate +2pp", { ...data, interestRate: (Number(data.interestRate) || 0) + 2 }])
  }
  out.push(["Rent -10%", t === "hmo" && data.avgRoomRate
    ? { ...data, monthlyRent: (Number(data.monthlyRent) || 0) * 0.9, avgRoomRate: Number(data.avgRoomRate) * 0.9 }
    : scale("monthlyRent", 0.9)])
  out.push(["Voids 8 weeks a year", t === "hmo" ? { ...data, voidWeeks: 8, hmoRoomVoidWeeks: 8 } : { ...data, voidWeeks: 8 }])
  if (t === "brr") {
    out.push(["ARV -10%", scale("arv", 0.9)])
    out.push(["Refurb +25%", scale("refurbishmentBudget", 1.25)])
    if (data.refinanceRate) out.push(["Refinance rate +2pp", { ...data, refinanceRate: Number(data.refinanceRate) + 2 }])
  }
  return out
}

/**
 * Base case plus stressed scenarios, each a full calculateAll re-run so
 * fees, tax, ICR caps and projections all follow.
 */
export function sensitivityTable(data: PropertyFormData, results: CalculationResults): SensitivityTable {
  const m = metricFor(data)
  const base = m.read(results)
  const rows: SensitivityRow[] = []
  if (base == null || !Number.isFinite(base)) return { metric: m.label, rows }
  rows.push({ scenario: "Base case (as on screen)", value: base, display: m.fmt(base), change: "" })
  for (const [label, nudged] of scenariosFor(data)) {
    let v: number | null | undefined
    try {
      v = m.read(calculateAll(nudged))
    } catch {
      v = null
    }
    if (v == null || !Number.isFinite(v)) continue
    rows.push({ scenario: label, value: v, display: m.fmt(v), change: signed(v - base) })
  }
  return { metric: m.label, rows }
}

// ── Rules versions ──────────────────────────────────────────────────────

export interface RuleVersionRow {
  rule: string
  version: string
  checked: string
  source: string
}

type TaxNationParams = Record<string, { effective_from?: string | null; source_url?: string; verified?: boolean }>

export function rulesVersionRows(data: PropertyFormData): RuleVersionRow[] {
  const nation = (data.nation ?? "england") as "england" | "scotland" | "wales"
  const taxName = nation === "scotland" ? "LBTT (Scotland)" : nation === "wales" ? "LTT (Wales)" : "SDLT (England & NI)"
  const nationParams = (taxParams as unknown as Record<string, TaxNationParams>)[nation] ?? {}
  const firstSource = Object.values(nationParams).find((p) => p?.source_url)?.source_url ?? ""
  const unverified = Object.values(nationParams).some((p) => p && p.verified === false)
  const rows: RuleVersionRow[] = [
    {
      rule: `Transaction tax: ${taxName}${unverified ? " (some rates not yet verified)" : ""}`,
      version: taxParams.rules_version,
      checked: taxParams.verified_on,
      source: firstSource,
    },
  ]
  if (data.purchaseType === "mortgage" || data.investmentType === "brr") {
    rows.push({
      rule: "Buy-to-let ICR stress test",
      version: ICR_RULES_VERSION,
      checked: icrParams.verified_on,
      source: ICR_SOURCE_URL,
    })
  }
  if (data.investmentType === "flip") {
    rows.push({
      rule: `Income Tax, NIC and CGT (${UK_PERSONAL_TAX_2026_27.taxYear})`,
      version: `uk-personal-tax-${UK_PERSONAL_TAX_2026_27.taxYear}`,
      checked: UK_PERSONAL_TAX_2026_27.checkedOn,
      source: UK_PERSONAL_TAX_2026_27.sources[0],
    })
  }
  rows.push({ rule: "Deal score bands", version: SCORE_SCALE_NOTE, checked: "—", source: "Metalyzi scoring (lib/score-bands)" })
  return rows
}

// ── Evidence & sources ──────────────────────────────────────────────────

export interface EvidenceRow {
  item: string
  value: string
  source: string
  basis: "Entered" | "Live data" | "Official" | "Assumed" | "Not available"
}

export function evidenceRows(
  data: PropertyFormData,
  results: CalculationResults,
  evidence: DealPdfEvidence | null | undefined,
  backendData?: BackendResults | null,
): EvidenceRow[] {
  const ev = evidence ?? {}
  const rows: EvidenceRow[] = [
    { item: "Purchase price", value: money(data.purchasePrice), source: "Entered by you", basis: "Entered" },
  ]
  if (data.investmentType !== "flip" && data.investmentType !== "development") {
    const rentComps = ev.rentalSummary
    rows.push({
      item: data.investmentType === "r2sa" ? "Revenue" : "Rent",
      value: money(data.investmentType === "r2sa" ? results.monthlyIncome : data.monthlyRent) + " / month",
      source: "Entered by you",
      basis: "Entered",
    })
    rows.push(
      rentComps && rentComps.count > 0
        ? {
            item: "Local rental listings",
            value: `${rentComps.count} listings · average ${money(rentComps.averageRent)} (${money(rentComps.minRent)}–${money(rentComps.maxRent)})`,
            source: "Live rental listings",
            basis: "Live data",
          }
        : { item: "Local rental listings", value: "Not retrieved for this report", source: "—", basis: "Not available" },
    )
  }
  const sold = ev.soldComps ?? []
  rows.push(
    sold.length
      ? {
          item: "Sold comparables",
          value: `${sold.length} sales${ev.soldAverage ? ` · average ${money(ev.soldAverage)}` : ""}`,
          source: [...new Set(sold.map((s) => s.source).filter(Boolean))].join(", ") || "Sold prices",
          basis: "Live data",
        }
      : { item: "Sold comparables", value: "Not retrieved for this report", source: "—", basis: "Not available" },
  )
  if (data.investmentType === "brr" || data.investmentType === "flip") {
    const arvBasis = data.arvBasis ?? "manual"
    rows.push({
      item: "After-repair value",
      value: money(data.arv),
      source: arvBasis === "assumed" ? "Assumed (no comparable evidence)" : `Basis: ${arvBasis}`,
      basis: arvBasis === "assumed" ? "Assumed" : "Entered",
    })
    const arv = ev.arvSummary
    if (arv && arv.count > 0) {
      rows.push({
        item: "ARV comparables",
        value: `${arv.count} sales · average ${money(arv.avgPrice)}`,
        source: "Rightmove sold / Land Registry",
        basis: "Live data",
      })
    }
  }
  const a4 = ev.article4
  const a4Legacy = backendData?.article_4
  rows.push(
    a4
      ? {
          item: "Article 4 direction",
          value: a4.status === "active" ? "In force" : a4.status === "proposed" ? "Proposed" : a4.status === "none" ? "None found" : "Unknown",
          source: a4.councils?.length ? `Council register: ${a4.councils.join(", ")}` : "Metalyzi Article 4 register",
          basis: a4.status === "unknown" ? "Not available" : "Live data",
        }
      : a4Legacy
        ? { item: "Article 4 direction", value: a4Legacy.is_article_4 ? "In force" : "None found", source: "Analyser area check", basis: "Live data" }
        : { item: "Article 4 direction", value: "Not checked", source: "—", basis: "Not available" },
  )
  rows.push({
    item: "Stamp duty / transaction tax",
    value: `${money(results.sdltAmount)}${results.sdltTaxName ? ` (${results.sdltTaxName})` : ""}`,
    source: rulesVersionRows(data)[0].source || "gov.uk",
    basis: "Official",
  })
  return rows
}

export { pctv as formatPct }
