"use client"

/**
 * Result-page layout sections, laid out to the approved Result board:
 *
 *   DealSummaryHeader     — address, meta, actions, big AI deal score
 *   KeyMetricsStrip       — strategy-aware key figures in the open
 *   ResultSection         — main-column section with a 26px heading
 *   SideSection           — sidebar block with a small uppercase heading
 *   ScoreSideCard         — sidebar score ring
 *   FiveYearProjectionCard— line chart (Cash flow ⇄ Equity toggle) + year table
 *   SdltBreakdownCard     — accordion row, expands to tax bands
 *   MortgageSummaryCard   — sidebar financing rows
 *   MonthlyCashFlowCard   — sidebar bars (rent, outgoings, net)
 *   AnalyseAnotherCard    — CTA band with plan/usage note
 *
 * Presentation only: every figure comes from the engine's results.
 */

import { useId, useState, type ReactNode } from "react"
import { useCredits } from "@/lib/useCredits"
import Link from "next/link"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { ArrowRight, ChevronLeft, ChevronRight, ImageOff, Plus, Sparkles } from "lucide-react"
import { scoreLegend, type StripMetric } from "@/lib/resultSummary"

import { Button } from "@/components/ui/button"
import { ScoreRing } from "@/components/mz/score"
import { Reveal } from "@/components/mz/reveal"
import { ListingModal, type ScrapedListing } from "./property-listing-card"
import type {
  CalculationResults,
  PropertyFormData,
  YearProjection,
} from "@/lib/types"
import type { ScoreResult } from "@/lib/dealScoring"
import { formatCurrency, formatPercent } from "@/lib/calculations"
import { getStrategyLabel } from "@/lib/dealCardMetrics"

const CHART_TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "12px",
  color: "var(--foreground)",
  fontSize: 13,
}

/** −£1,234 with a true minus sign; £1,234 otherwise. */
function money(n: number): string {
  const r = Math.round(n)
  return r < 0 ? `−${formatCurrency(Math.abs(r))}` : formatCurrency(r)
}

// ── Shared section shells ─────────────────────────────────────────────────

export function ResultSection({
  title,
  description,
  aside,
  children,
  id,
  className = "",
}: {
  title: string
  description?: ReactNode
  aside?: ReactNode
  children: ReactNode
  id?: string
  className?: string
}) {
  const headingId = id ? `${id}-h` : undefined
  return (
    <Reveal as="section" aria-labelledby={headingId} className={`min-w-0 ${className}`}>
      <div className="mb-[22px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5">
        <div className="min-w-0">
          <h2
            id={headingId}
            className="font-heading text-[26px] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground"
          >
            {title}
          </h2>
          {description && (
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {aside}
      </div>
      {children}
    </Reveal>
  )
}

export function SideSection({
  title,
  children,
  className = "",
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <Reveal as="section" className={`min-w-0 ${className}`}>
      <h3 className="mb-1.5 font-sans text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
        {title}
      </h3>
      {children}
    </Reveal>
  )
}

/** Board-style label/value row with a hairline under it. */
export function ResultRow({
  label,
  value,
  variant,
}: {
  label: ReactNode
  value: ReactNode
  /** "total" draws a navy rule above; "key" also enlarges the value. */
  variant?: "total" | "key"
}) {
  const strong = variant === "total" || variant === "key"
  return (
    <div
      className={`num flex justify-between gap-4 py-3 text-[14.5px] ${
        strong
          ? "-mt-px border-t border-foreground"
          : "border-b border-border last:border-b-0"
      }`}
    >
      <span className={strong ? "font-bold text-foreground" : "text-muted-foreground"}>{label}</span>
      <b
        className={`text-right ${
          variant === "key"
            ? "font-heading text-xl font-extrabold text-foreground"
            : strong
            ? "font-bold text-foreground"
            : "font-semibold text-foreground"
        }`}
      >
        {value}
      </b>
    </div>
  )
}

// ── A. Deal summary header ────────────────────────────────────────────────

const PROPERTY_TYPE_LABEL: Record<string, string> = {
  "semi-detached": "Semi-detached",
  detached: "Detached",
  terraced: "Terraced",
  "end-terrace": "End-terrace",
  bungalow: "Bungalow",
  cottage: "Cottage",
  house: "House",
  flat: "Flat",
  commercial: "Commercial",
}

/** Main photo, 16:9, with arrows and thumbnails when there are several.
 *  No photo → a same-size placeholder; nothing is ever substituted. */
function PhotoHero({ images, alt }: { images: string[]; alt: string }) {
  const [broken, setBroken] = useState<Set<string>>(new Set())
  const photos = images.filter((src) => src && !broken.has(src))
  const [index, setIndex] = useState(0)
  const i = photos.length > 0 ? Math.min(index, photos.length - 1) : 0
  const go = (d: number) => setIndex((i + d + photos.length) % photos.length)

  if (photos.length === 0) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-[20px] border border-border bg-quiet text-muted-foreground">
        <ImageOff className="size-6" aria-hidden />
        <span className="text-sm font-medium">No photo available</span>
      </div>
    )
  }

  return (
    <div className="min-w-0">
      <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-quiet">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={photos[i]}
          src={photos[i]}
          alt={alt}
          className="size-full object-cover"
          onError={() => setBroken((b) => new Set(b).add(photos[i]))}
        />
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-foreground transition-colors hover:bg-background"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-foreground transition-colors hover:bg-background"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
            <span className="num absolute bottom-3 right-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-semibold text-foreground">
              {i + 1} / {photos.length}
            </span>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
          {photos.slice(0, 12).map((src, k) => (
            <button
              key={src}
              type="button"
              onClick={() => setIndex(k)}
              aria-label={`Show photo ${k + 1}`}
              aria-current={k === i}
              className={`h-10 w-[60px] shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                k === i ? "border-foreground" : "border-transparent opacity-70 hover:opacity-100"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="size-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function DealSummaryHeader({
  data,
  score,
  label,
  listing,
  analysedAt,
  actions,
}: {
  data: PropertyFormData
  score: number
  label: string
  /** Scraped listing (Rightmove/OTM) — renders the photos + View details. */
  listing?: ScrapedListing | null
  analysedAt?: string | Date | null
  /** New analysis, save and download buttons from the page. */
  actions?: ReactNode
}) {
  const [showDetails, setShowDetails] = useState(false)

  const typeLabel =
    PROPERTY_TYPE_LABEL[data.propertyTypeDetail ?? ""] ??
    PROPERTY_TYPE_LABEL[data.propertyType] ??
    "Property"
  const date = analysedAt ? new Date(analysedAt) : new Date()
  const dateLabel = date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })

  const address = data.address || listing?.address || ""
  const price = data.purchasePrice || listing?.price || 0
  const sourceLabel =
    listing?.source === "rightmove"
      ? "Rightmove"
      : listing?.source === "onthemarket"
      ? "OnTheMarket"
      : listing?.source
  const tag =
    "inline-flex items-center rounded-full border border-foreground px-3 py-1 text-xs font-bold uppercase tracking-[0.05em] text-foreground"

  return (
    <header className="grid grid-cols-1 items-start gap-x-10 gap-y-6 border-b border-border pb-9 pt-8 min-[901px]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <PhotoHero images={listing?.images ?? []} alt={address ? `Photo of ${address}` : "Property photo"} />

      <div className="min-w-0">
        <p className="eyebrow">Deal analysis</p>

        {/* Address, with the score at the end of the same row. */}
        <div className="mt-3 flex items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            {address && (
              <h1 className="font-heading text-[clamp(26px,3.2vw,38px)] font-extrabold leading-[1.05] tracking-[-0.03em] text-foreground [overflow-wrap:anywhere]">
                {address}
              </h1>
            )}
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              {price > 0 && (
                <>
                  <b className="num font-semibold text-foreground">{formatCurrency(price)}</b>
                  {" · "}
                </>
              )}
              {data.postcode && <>{data.postcode} · </>}
              {typeLabel}
              {data.bedrooms > 0 && <> · {data.bedrooms} bed</>}
              {" · "}Analysed {dateLabel}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-center text-center" aria-label={`AI deal score ${Math.round(score)} out of 100, ${label}`}>
            <ScoreRing score={Math.round(score)} size={84} stroke={7} caption="/100" />
            <span className={`mt-2 ${tag} px-2.5 py-0.5 text-[10.5px]`}>{label}</span>
            <p className="mt-1.5 whitespace-nowrap text-[11.5px] text-muted-foreground">{scoreLegend(score)}</p>
          </div>
        </div>

        {/* Strategy tag (a label, not a button) and the listing link. */}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className={tag}>{getStrategyLabel(data.investmentType)}</span>
          {listing && (
            <button
              type="button"
              onClick={() => setShowDetails(true)}
              className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-foreground underline underline-offset-[3px]"
            >
              {sourceLabel ? `View the ${sourceLabel} listing` : "View listing details"}
            </button>
          )}
        </div>
      </div>

      {/* Actions: one row under the photo and address, left-aligned so the
          floating chat button never sits on top of them. Stacked on phones. */}
      {actions && <div className="min-w-0 min-[901px]:col-span-2">{actions}</div>}

      {/* Full listing details open in a modal. */}
      {showDetails && listing && (
        <ListingModal listing={listing} onClose={() => setShowDetails(false)} />
      )}
    </header>
  )
}

// ── B. Key metrics strip ───────────────────────────────────────────────────

export type { StripMetric } from "@/lib/resultSummary"

export function KeyMetricsStrip({ items }: { items: StripMetric[] }) {
  if (items.length === 0) return null
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-[26px] pb-14 pt-9 min-[721px]:grid-cols-4 min-[721px]:gap-8">
      {items.map((m, i) => (
        <Reveal key={m.label} delay={Math.min(i, 7) * 40} className="min-w-0">
          <small className="block text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {m.label}
          </small>
          <b
            className={`num mt-1.5 block font-heading text-[clamp(24px,3vw,30px)] font-extrabold leading-[1.1] tracking-[-0.03em] ${
              m.positive === false ? "text-destructive" : "text-foreground"
            }`}
          >
            {m.value}
          </b>
          {m.sub && <span className="mt-1 block text-[13px] text-muted-foreground">{m.sub}</span>}
        </Reveal>
      ))}
    </div>
  )
}

// ── Deal summary — plain sentences from this deal's own figures ────────

export function DealSummaryNote({ text }: { text: string }) {
  if (!text) return null
  return (
    <Reveal as="section" aria-labelledby="deal-summary-h" className="-mt-4 max-w-[760px] pb-14">
      <h2 id="deal-summary-h" className="eyebrow">
        Deal summary
      </h2>
      <p className="mt-3 text-[16px] leading-[1.65] text-foreground">{text}</p>
    </Reveal>
  )
}

// ── Sidebar score ring ────────────────────────────────────────────────────

export function ScoreSideCard({ result }: { result: ScoreResult }) {
  const names = result.categories.map((c) => c.name.toLowerCase())
  const scoredOn =
    names.length > 1
      ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
      : names[0]
  return (
    <SideSection title="Deal score">
      <div className="mt-3 flex items-center gap-5">
        <ScoreRing score={result.total} />
        <div className="min-w-0">
          <b className="mb-1 block font-heading text-lg leading-tight text-foreground">{result.label}</b>
          {scoredOn && (
            <p className="text-[13.5px] leading-relaxed text-muted-foreground">Scored on {scoredOn}.</p>
          )}
        </div>
      </div>
    </SideSection>
  )
}

// ── Segmented toggle ──────────────────────────────────────────────────────

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-full bg-quiet p-[3px]">
      {options.map(([key, lbl]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`min-h-9 rounded-full px-3.5 text-[13.5px] font-semibold transition-colors duration-200 ${
            value === key
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {lbl}
        </button>
      ))}
    </div>
  )
}

// ── C-left. 5-Year projection (toggle chart + year table) ──────────────────

const TH = "border-b border-border py-2.5 pr-3 text-left text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
const TD = "border-b border-border py-[11px] pr-3"

export function FiveYearProjectionCard({
  projection,
  capitalGrowthRate,
  annualRentIncrease,
  assumesNoRefinance,
}: {
  projection: YearProjection[]
  capitalGrowthRate?: number
  annualRentIncrease?: number
  /** Bridged purchase with no refinance modelled (results.projectionAssumesNoRefinance). */
  assumesNoRefinance?: boolean
}) {
  const [view, setView] = useState<"cashflow" | "equity">("cashflow")
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "")
  if (!projection || projection.length === 0) return null

  const chartData = projection.map((y) => ({
    name: `Year ${y.year}`,
    "Annual cash flow": Math.round(y.annualCashFlow),
    "Cumulative cash flow": Math.round(y.cumulativeCashFlow),
    Equity: Math.round(y.equity),
  }))

  const axisTick = { fill: "var(--faint)", fontSize: 11 }

  // Green above £0, red below. A line that crosses £0 gets a hard split
  // (two flat colours meeting at the zero line, no blend).
  const series = {
    "Cumulative cash flow": chartData.map((d) => d["Cumulative cash flow"]),
    "Annual cash flow": chartData.map((d) => d["Annual cash flow"]),
    Equity: chartData.map((d) => d.Equity),
  } as const
  type SeriesKey = keyof typeof series
  const splitId = (k: SeriesKey) => `mz-split-${uid}-${k.replace(/\s+/g, "-").toLowerCase()}`
  const strokeFor = (k: SeriesKey) => {
    const v = series[k]
    const min = Math.min(...v)
    const max = Math.max(...v)
    if (min >= 0) return "var(--chart-up)"
    if (max <= 0) return "var(--chart-down)"
    return `url(#${splitId(k)})`
  }
  const zeroOffset = (k: SeriesKey) => {
    const v = series[k]
    const min = Math.min(...v)
    const max = Math.max(...v)
    return max - min === 0 ? 1 : Math.min(1, Math.max(0, max / (max - min)))
  }
  const hasNegative = (k: SeriesKey) => series[k].some((n) => n < 0)
  const signDot = (props: { cx?: number; cy?: number; value?: number; index?: number }) => (
    <circle
      key={props.index}
      cx={props.cx}
      cy={props.cy}
      r={3.5}
      fill="var(--background)"
      strokeWidth={2}
      stroke={(props.value ?? 0) < 0 ? "var(--chart-down)" : "var(--chart-up)"}
    />
  )
  const Swatch = ({ k, dashed }: { k: SeriesKey; dashed?: boolean }) => (
    <span className="inline-flex" aria-hidden>
      <i className={`inline-block w-[18px] border-t-[2.5px] border-chart-up ${dashed ? "border-dashed" : ""}`} />
      {hasNegative(k) && (
        <i className={`ml-0.5 inline-block w-[10px] border-t-[2.5px] border-chart-down ${dashed ? "border-dashed" : ""}`} />
      )}
    </span>
  )

  return (
    <ResultSection
      id="projection"
      title={`${projection.length}-year projection`}
      description={
        <>
          Assumes {capitalGrowthRate ?? 4}% capital growth a year
          {annualRentIncrease !== undefined && ` and a ${annualRentIncrease}% rent increase`}.
        </>
      }
      aside={
        <Segmented
          label="Chart view"
          value={view}
          onChange={setView}
          options={[
            ["cashflow", "Cash flow"],
            ["equity", "Equity"],
          ] as const}
        />
      }
    >
      {assumesNoRefinance && (
        <p role="note" className="-mt-2 mb-4 text-[13px] font-medium text-warning">
          Projection assumes no refinance: the bridge balance due at exit is carried as the loan.
        </p>
      )}
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              {(Object.keys(series) as SeriesKey[]).map((k) => (
                <linearGradient key={k} id={splitId(k)} x1="0" y1="0" x2="0" y2="1">
                  <stop offset={zeroOffset(k)} stopColor="var(--chart-up)" />
                  <stop offset={zeroOffset(k)} stopColor="var(--chart-down)" />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
            <YAxis
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={52}
              tickFormatter={(v) => `£${(v / 1000).toFixed(0)}k`}
            />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              formatter={(value: number) => [`£${value.toLocaleString("en-GB")}`, undefined]}
            />
            {/* NOTE: recharts ignores children wrapped in fragments —
                each Line must be a direct (conditional) child.      */}
            {view === "cashflow" && (
              <Line
                type="monotone"
                dataKey="Cumulative cash flow"
                stroke={strokeFor("Cumulative cash flow")}
                strokeWidth={2.5}
                dot={signDot}
              />
            )}
            {view === "cashflow" && (
              <Line
                type="monotone"
                dataKey="Annual cash flow"
                stroke={strokeFor("Annual cash flow")}
                strokeDasharray="5 5"
                strokeWidth={2}
                dot={false}
              />
            )}
            {view === "equity" && (
              <Line
                type="monotone"
                dataKey="Equity"
                stroke={strokeFor("Equity")}
                strokeWidth={2.5}
                dot={signDot}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-[18px] text-[13px] text-muted-foreground">
        {view === "cashflow" ? (
          <>
            <span className="inline-flex items-center gap-2">
              <Swatch k="Cumulative cash flow" />
              Cumulative cash flow
            </span>
            <span className="inline-flex items-center gap-2">
              <Swatch k="Annual cash flow" dashed />
              Annual cash flow
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-2">
            <Swatch k="Equity" />
            Equity (value minus the loan)
          </span>
        )}
      </div>

      {/* Year-by-year table */}
      <div className="mt-[22px] overflow-x-auto">
        <table className="num w-full border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={TH}>Year</th>
              <th scope="col" className={`${TH} text-right`}>Annual rent</th>
              <th scope="col" className={`${TH} text-right`}>Cash flow</th>
              <th scope="col" className={`${TH} text-right`}>Cumulative</th>
              <th scope="col" className={`${TH} !pr-0 text-right`}>Equity</th>
            </tr>
          </thead>
          <tbody>
            {projection.map((y) => (
              <tr key={y.year} className="[&:last-child>td]:border-b-0">
                <td className={`${TD} text-foreground`}>{y.year}</td>
                <td className={`${TD} text-right text-foreground`}>
                  {formatCurrency(Math.round(y.annualRent))}
                </td>
                <td
                  className={`${TD} text-right font-semibold ${
                    y.annualCashFlow >= 0 ? "text-foreground" : "text-destructive"
                  }`}
                >
                  {money(y.annualCashFlow)}
                </td>
                <td className={`${TD} text-right text-foreground`}>{money(y.cumulativeCashFlow)}</td>
                <td className={`${TD} pr-0 text-right text-foreground`}>
                  {formatCurrency(Math.round(y.equity))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ResultSection>
  )
}

// ── C-left. SDLT breakdown accordion ───────────────────────────────────────

export function SdltBreakdownCard({
  amount,
  breakdown,
  buyerType,
  taxName = "SDLT",
  notes = [],
}: {
  amount: number
  breakdown: { band: string; tax: number }[]
  buyerType?: PropertyFormData["buyerType"]
  /** "SDLT" | "LBTT" | "LBTT + ADS" | "LTT" (P2-02) */
  taxName?: string
  notes?: string[]
}) {
  const [open, setOpen] = useState(false)
  if (amount <= 0) return null
  const note =
    taxName !== "SDLT"
      ? taxName === "LBTT + ADS"
        ? "Scottish LBTT plus the Additional Dwelling Supplement."
        : taxName === "LTT"
        ? "Welsh Land Transaction Tax."
        : "Scottish LBTT."
      : buyerType === "first-time"
      ? "First-time buyer rates applied."
      : buyerType === "additional"
      ? "Includes the 5% surcharge on additional properties."
      : "Standard residential rates applied."
  return (
    <Reveal as="section" aria-label={`${taxName} breakdown`} className="min-w-0">
      <div className="border-y border-border">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="sdlt-bands"
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 w-full items-center gap-4 py-4 text-left text-foreground"
        >
          <span className="font-heading text-[19px] font-extrabold tracking-[-0.02em]">{taxName} breakdown</span>
          <span className="num ml-auto text-[15px] font-bold">{formatCurrency(amount)} due</span>
          <Plus
            aria-hidden
            className={`size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${
              open ? "rotate-45" : ""
            }`}
          />
        </button>
        <div
          id="sdlt-bands"
          className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none"
          style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
        >
          <div className="min-h-0 overflow-hidden" style={{ visibility: open ? "visible" : "hidden" }}>
            <p className="pb-1.5 text-[13.5px] text-muted-foreground">{note}</p>
            <div className="pb-3">
              {breakdown.map((band) => (
                <ResultRow key={band.band} label={band.band} value={formatCurrency(band.tax)} />
              ))}
            </div>
            {notes.map((n) => (
              <p key={n} className="pb-3 text-[12.5px] text-faint">
                {n}
              </p>
            ))}
          </div>
        </div>
      </div>
    </Reveal>
  )
}

// ── C-right. Mortgage summary ──────────────────────────────────────────────

export function MortgageSummaryCard({
  data,
  results,
}: {
  data: PropertyFormData
  results: CalculationResults
}) {
  if (data.purchaseType === "cash" || results.mortgageAmount <= 0) return null

  const isBridging =
    data.purchaseType === "bridging-loan" && results.bridgingLoanDetails

  return (
    <SideSection title={isBridging ? "Bridging loan" : "Mortgage"}>
      <div>
        <ResultRow label="Property value" value={formatCurrency(data.purchasePrice)} />
        <ResultRow
          label={`Deposit (${data.depositPercentage}%)`}
          value={formatCurrency(results.depositAmount)}
        />
        <ResultRow
          label={isBridging ? "Bridging loan" : "Loan amount"}
          value={formatCurrency(results.mortgageAmount)}
        />
        <ResultRow label="LTV" value={`${100 - data.depositPercentage}%`} />
        {isBridging && results.bridgingLoanDetails ? (
          <>
            <ResultRow
              label={`Rate (${results.bridgingLoanDetails.monthlyInterestRate}% a month)`}
              value={formatCurrency(results.bridgingLoanDetails.monthlyInterest) + "/mo"}
            />
            <ResultRow
              label={`Total interest (${results.bridgingLoanDetails.termMonths} months)`}
              value={formatCurrency(results.bridgingLoanDetails.totalInterest)}
            />
            <ResultRow
              label={`Arrangement fee${results.bridgingLoanDetails.interestTreatment === "retained" ? " + retained interest" : ""} (at completion)`}
              value={formatCurrency(results.bridgingLoanDetails.upfrontCost ?? results.bridgingLoanDetails.arrangementFee)}
            />
            <ResultRow
              label="Exit fee (at exit)"
              value={formatCurrency(results.bridgingLoanDetails.exitFee)}
            />
            <ResultRow
              label="Total bridging cost"
              value={formatCurrency(results.bridgingLoanDetails.totalCost)}
            />
            {results.bridgingLoanDetails.exitLiability !== undefined && (
              <ResultRow
                label={`Due at exit${results.bridgingLoanDetails.interestTreatment === "retained" ? "" : " (incl. rolled-up interest)"}`}
                value={formatCurrency(results.bridgingLoanDetails.exitLiability)}
              />
            )}
            <p role="alert" className="mt-3 text-[13px] font-medium text-warning">
              Bridge term ends month {results.bridgingLoanDetails.termEndsMonth ?? results.bridgingLoanDetails.termMonths}: refinance or sell.
            </p>
          </>
        ) : (
          <>
            <ResultRow label={`Rate (${data.mortgageType})`} value={formatPercent(data.interestRate)} />
            <ResultRow label="Monthly payment" value={formatCurrency(results.monthlyMortgagePayment)} />
            <ResultRow label="Annual interest" value={formatCurrency(results.annualMortgageCost)} />
          </>
        )}
      </div>
    </SideSection>
  )
}

// ── C-right. Monthly cash flow bars ────────────────────────────────────────

export function MonthlyCashFlowCard({
  data,
  results,
}: {
  data: PropertyFormData
  results: CalculationResults
}) {
  if (results.monthlyIncome <= 0) return null

  const agent = Math.round(
    data.monthlyRent * ((data.managementFeePercent || 0) / 100),
  )
  const reserve = Math.max(
    0,
    Math.round(results.monthlyRunningCosts) - agent,
  )
  const net = Math.round(results.monthlyCashFlow)
  const income = Math.round(results.monthlyIncome)

  const rows = [
    { name: "Rent", value: income, out: false },
    { name: "Mortgage", value: Math.round(results.monthlyMortgagePayment), out: true },
    {
      name: `Management${data.managementFeePercent ? ` (${data.managementFeePercent}%)` : ""}`,
      value: agent,
      out: true,
    },
    { name: "Running costs", value: reserve, out: true },
  ].filter((b) => !b.out || b.value > 0)

  const width = (v: number) =>
    `${Math.max(2, Math.min(100, income > 0 ? (v / income) * 100 : 0))}%`

  return (
    <SideSection title="Monthly cash flow">
      <div className="num mt-3 grid gap-3.5">
        {rows.map((r, i) => (
          <div key={r.name}>
            <div className="mb-1.5 flex justify-between text-[13.5px]">
              <span className="text-muted-foreground">{r.name}</span>
              <b className="font-semibold text-foreground">{r.out ? money(-r.value) : formatCurrency(r.value)}</b>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-track">
              <i
                className={`mz-bar block h-full rounded-full ${r.out ? "bg-faint" : "bg-foreground"}`}
                style={{ width: width(r.value), animationDelay: `${i * 0.1}s` }}
              />
            </div>
          </div>
        ))}
        <div className="flex items-baseline justify-between border-t border-foreground pt-3.5">
          <span className="font-semibold text-foreground">Net monthly</span>
          <b
            className={`font-heading text-2xl font-extrabold tracking-[-0.02em] ${
              net >= 0 ? "text-foreground" : "text-destructive"
            }`}
          >
            {net >= 0 ? "+" : ""}
            {money(net)}
          </b>
        </div>
      </div>
    </SideSection>
  )
}

// ── D. "Analyse another property" CTA band ─────────────────────────────────

export function AnalyseAnotherCard({
  onNewAnalysis,
  onUpgrade,
}: {
  onNewAnalysis?: () => void
  onUpgrade?: () => void
}) {
  const credits = useCredits()

  const remaining = credits
    ? Math.max(0, credits.freeLimit - credits.freeUsed) + credits.creditBalance
    : null

  const linkClass =
    "inline-flex min-h-12 items-center text-[14.5px] font-semibold text-band-foreground underline underline-offset-[3px]"

  return (
    <Reveal
      as="section"
      aria-labelledby="another-h"
      className="rounded-[20px] bg-band px-[clamp(22px,4.5vw,48px)] py-[60px] text-band-foreground print:hidden"
    >
      <h2
        id="another-h"
        className="max-w-[640px] font-heading text-[clamp(30px,4.4vw,44px)] font-extrabold leading-[1.05] tracking-[-0.03em]"
      >
        Analyse another property
      </h2>
      <p className="mb-[26px] mt-3.5 max-w-[520px] leading-relaxed text-band-muted">
        {credits?.isUnlimited ? (
          <>
            <Sparkles className="mr-1.5 inline size-4" aria-hidden />
            Pro: unlimited analyses.
          </>
        ) : remaining !== null ? (
          `Paste a listing link or enter the details. ${remaining} analys${remaining === 1 ? "is" : "es"} remaining on your plan.`
        ) : (
          "Paste a listing link or enter the details to run your next deal."
        )}
      </p>
      <div className="flex flex-wrap items-center gap-[18px]">
        <Button size="lg" className="gap-2" onClick={onNewAnalysis}>
          New analysis
          <ArrowRight className="size-4" aria-hidden />
        </Button>
        {!credits?.isUnlimited &&
          (onUpgrade ? (
            <button type="button" className={linkClass} onClick={onUpgrade}>
              Upgrade to Pro
            </button>
          ) : (
            <Link href="/account#credits" className={linkClass}>
              Upgrade to Pro
            </Link>
          ))}
      </div>
    </Reveal>
  )
}
