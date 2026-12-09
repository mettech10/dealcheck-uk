"use client"

/**
 * Result-page layout sections — the structural building blocks for the
 * restructured analysis result page:
 *
 *   DealSummaryHeader     — property meta line + AI deal score card (top row)
 *   KeyMetricsStrip       — single horizontal card of strategy-aware metrics
 *   FiveYearProjectionCard— line chart (Cash Flow ⇄ Equity toggle) + Y1–Y5 table
 *   SdltBreakdownCard     — collapsed accordion row, expands to SDLT bands
 *   MortgageSummaryCard   — sidebar financing summary
 *   MonthlyCashFlowCard   — sidebar bar chart (rent → costs → net)
 *   AnalyseAnotherCard    — sidebar CTA with plan/usage note
 *
 * All colours come from the existing theme tokens (--chart-*, --primary,
 * text-success/-warning/-destructive, Card/border styles) — no new colours.
 */

import { useState } from "react"
import { useCredits } from "@/lib/useCredits"
import Link from "next/link"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { ArrowRight, Sparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { getScoreColor } from "./deal-score"
import { scoreBadgeClass } from "@/lib/score-bands"
import { ListingModal, type ScrapedListing } from "./property-listing-card"
import type {
  CalculationResults,
  PropertyFormData,
  YearProjection,
  ProjectionV2,
} from "@/lib/types"
import { formatCurrency, formatPercent } from "@/lib/calculations"

const CHART_TOOLTIP_STYLE = {
  backgroundColor: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--foreground)",
}

// ── A. Deal summary header row ─────────────────────────────────────────────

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

export function DealSummaryHeader({
  data,
  score,
  label,
  listing,
  analysedAt,
}: {
  data: PropertyFormData
  score: number
  label: string
  /** Scraped listing (Rightmove/OTM) — renders the photo + View details. */
  listing?: ScrapedListing | null
  analysedAt?: string | Date | null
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
  const scoreColor = getScoreColor(score)
  const badgeClass = scoreBadgeClass(score)

  const address = data.address || listing?.address || ""
  const price = data.purchasePrice || listing?.price || 0
  const thumb = listing?.images?.[0]
  const sourceLabel =
    listing?.source === "rightmove"
      ? "Rightmove"
      : listing?.source === "onthemarket"
      ? "OnTheMarket"
      : listing?.source

  return (
    /* Single header block — property identity left, score right, one thin
       rule underneath separating it from the metrics strip. */
    <div className="flex flex-col gap-4 border-b border-border/40 pb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          {thumb && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={thumb}
              alt={address ? `Photo of ${address}` : "Property photo"}
              className="h-20 w-28 shrink-0 rounded-lg border border-border/40 object-cover"
              onError={(e) => {
                ;(e.target as HTMLImageElement).style.display = "none"
              }}
            />
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Deal Analysis
            </p>
            {address && (
              <h2 className="text-xl font-semibold leading-tight text-foreground sm:text-2xl">
                {address}
              </h2>
            )}
            <p className="text-sm text-muted-foreground">
              {price > 0 && (
                <span className="font-medium text-foreground">
                  {formatCurrency(price)}
                  {" · "}
                </span>
              )}
              {data.postcode && <>{data.postcode} · </>}
              {typeLabel}
              {data.bedrooms > 0 && <> · {data.bedrooms} bed</>}
              {" · "}Analysed {dateLabel}
            </p>
            {listing && (
              <button
                type="button"
                onClick={() => setShowDetails(true)}
                className="mt-1 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                {sourceLabel && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium">
                    {sourceLabel}
                  </span>
                )}
                View details
              </button>
            )}
          </div>
        </div>

        {/* AI Deal Score — same level as the property block */}
        <div className="flex min-w-[170px] flex-col items-center gap-1.5 px-4 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            AI Deal Score
          </p>
          <p className="leading-none">
            <span className="text-4xl font-bold" style={{ color: scoreColor }}>
              {score}
            </span>
            <span className="ml-1 text-sm text-muted-foreground">/100</span>
          </p>
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${badgeClass}`}
          >
            {label}
          </span>
        </div>
      </div>

      {/* Full listing details open directly in a modal — no intermediate
          card expanding under the header. */}
      {showDetails && listing && (
        <ListingModal listing={listing} onClose={() => setShowDetails(false)} />
      )}
    </div>
  )
}

// ── B. Key metrics strip ───────────────────────────────────────────────────

export interface StripMetric {
  label: string
  value: string
  sub?: string
  /** true → success tint, false → destructive tint, undefined → plain */
  positive?: boolean
}

export function KeyMetricsStrip({ items }: { items: StripMetric[] }) {
  if (items.length === 0) return null
  return (
    <Card>
      <CardContent className="grid grid-cols-2 gap-x-6 gap-y-5 py-5 sm:grid-cols-4 lg:grid-cols-8">
        {items.map((m) => (
          <div key={m.label} className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {m.label}
            </span>
            <span
              className={`text-lg font-semibold leading-tight ${
                m.positive === true
                  ? "text-success"
                  : m.positive === false
                  ? "text-destructive"
                  : "text-foreground"
              }`}
            >
              {m.value}
            </span>
            {m.sub && (
              <span className="text-xs text-muted-foreground">{m.sub}</span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

// ── C-left. 5-Year projection (toggle chart + year table) ──────────────────

export function FiveYearProjectionCard({
  projection: projection5,
  summary,
  capitalGrowthRate,
  annualRentIncrease,
  assumesNoRefinance,
}: {
  projection: YearProjection[]
  /** Projection v2 (P3-03): horizon, rate reset, IRR. Falls back to the 5-year rows. */
  summary?: ProjectionV2
  capitalGrowthRate?: number
  annualRentIncrease?: number
  /** Bridged purchase with no refinance modelled (results.projectionAssumesNoRefinance). */
  assumesNoRefinance?: boolean
}) {
  const [view, setView] = useState<"cashflow" | "equity" | "return">("cashflow")
  const projection = summary?.years ?? projection5
  if (!projection || projection.length === 0) return null
  const horizon = projection.length

  const chartData = projection.map((y) => ({
    name: `Y${y.year}`,
    "Annual Cash Flow": Math.round(y.annualCashFlow),
    "Cumulative Cash Flow": Math.round(y.cumulativeCashFlow),
    Equity: Math.round(y.equity),
    "Cumulative Return": Math.round(y.totalReturn),
  }))
  const stats: Array<[string, string, string?]> = summary
    ? [
        ["IRR", summary.irr == null ? "—" : `${summary.irr.toFixed(2)}%`, summary.sellAtEnd ? `Selling in year ${horizon}` : `Holding at year ${horizon}`],
        ["Equity multiple", summary.equityMultiple == null ? "—" : `${summary.equityMultiple.toFixed(2)}×`],
        [summary.sellAtEnd ? "Net sale proceeds" : "Equity at end", formatCurrency(summary.terminalValue), summary.sellAtEnd ? `after ${formatCurrency(summary.saleCosts)} sale costs and loan repayment` : "before sale costs"],
      ]
    : []

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">{horizon}-Year Projection</CardTitle>
            <CardDescription>
              Assuming {capitalGrowthRate ?? 4}% capital growth
              {annualRentIncrease !== undefined &&
                ` and ${annualRentIncrease}% rent increase`}
            </CardDescription>
            {assumesNoRefinance && (
              <p
                role="note"
                className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300"
              >
                Projection assumes no refinance: the bridge balance due at exit is carried as the loan.
              </p>
            )}
            {summary?.fixYears != null && summary.rateAfterFix != null && summary.fixYears < horizon && (
              <p role="note" className="mt-2 text-xs text-muted-foreground">
                Rate resets to {summary.rateAfterFix}% when the {summary.fixYears}-year fix ends (from year {summary.fixYears + 1}).
              </p>
            )}
          </div>
          {/* Cash Flow ⇄ Equity toggle */}
          <div className="flex rounded-lg border border-border/50 bg-muted/30 p-0.5">
            {(
              [
                ["cashflow", "Cash flow"],
                ["equity", "Equity"],
                ["return", "Return"],
              ] as const
            ).map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  view === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {stats.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="projection-returns">
            {stats.map(([label, value, sub]) => (
              <div key={label} className="rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
                <div className="text-lg font-semibold tabular-nums text-foreground">{value}</div>
                {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
              </div>
            ))}
          </div>
        )}
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="name"
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              />
              <YAxis
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                tickFormatter={(v) => `£${(v / 1000).toFixed(0)}k`}
              />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(value: number) => [
                  `£${value.toLocaleString()}`,
                  undefined,
                ]}
              />
              {/* NOTE: recharts ignores children wrapped in fragments —
                  each Line must be a direct (conditional) child.      */}
              {view === "cashflow" && (
                <Line
                  type="monotone"
                  dataKey="Annual Cash Flow"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              )}
              {view === "cashflow" && (
                <Line
                  type="monotone"
                  dataKey="Cumulative Cash Flow"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              )}
              {view === "equity" && (
                <Line
                  type="monotone"
                  dataKey="Equity"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              )}
              {view === "return" && (
                <Line
                  type="monotone"
                  dataKey="Cumulative Return"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Year-by-year table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-4 font-semibold">Year</th>
                <th className="py-2 pr-4 font-semibold">Annual Rent</th>
                <th className="py-2 pr-4 font-semibold">Mortgage</th>
                <th className="py-2 pr-4 font-semibold">Cash Flow</th>
                <th className="py-2 pr-4 font-semibold">Cumulative CF</th>
                <th className="py-2 font-semibold">Equity</th>
              </tr>
            </thead>
            <tbody>
              {projection.map((y) => (
                <tr key={y.year} className="border-b border-border/30 last:border-0">
                  <td className="py-2 pr-4 text-muted-foreground">Y{y.year}</td>
                  <td className="py-2 pr-4 text-foreground">
                    {formatCurrency(Math.round(y.annualRent))}
                  </td>
                  <td className="py-2 pr-4 text-foreground">
                    {formatCurrency(Math.round(y.annualMortgage ?? 0))}
                  </td>
                  <td
                    className={`py-2 pr-4 font-medium ${
                      y.annualCashFlow >= 0 ? "text-success" : "text-destructive"
                    }`}
                  >
                    {formatCurrency(Math.round(y.annualCashFlow))}
                  </td>
                  <td className="py-2 pr-4 text-foreground">
                    {formatCurrency(Math.round(y.cumulativeCashFlow))}
                  </td>
                  <td className="py-2 font-medium text-foreground">
                    {formatCurrency(Math.round(y.equity))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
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
  if (amount <= 0) return null
  return (
    <Card className="py-0">
      <Accordion type="single" collapsible>
        <AccordionItem value="sdlt" className="border-0 px-6">
          <AccordionTrigger className="py-4 hover:no-underline">
            <span className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              {taxName} Breakdown
            </span>
            <span className="ml-auto mr-2 text-sm font-bold text-foreground">
              {formatCurrency(amount)} due
            </span>
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-1.5 pb-4">
            <p className="mb-1 text-xs text-muted-foreground">
              {taxName !== "SDLT"
                ? taxName === "LBTT + ADS"
                  ? "Scottish LBTT plus the Additional Dwelling Supplement."
                  : taxName === "LTT"
                  ? "Welsh Land Transaction Tax."
                  : "Scottish LBTT."
                : buyerType === "first-time"
                ? "First-time buyer rates applied."
                : buyerType === "additional"
                ? "Includes 5% additional-property surcharge."
                : "Standard residential rates applied."}
            </p>
            {breakdown.map((band) => (
              <div
                key={band.band}
                className="flex items-center justify-between text-sm"
              >
                <span className="text-muted-foreground">Band: {band.band}</span>
                <span className="font-medium text-foreground">
                  {formatCurrency(band.tax)}
                </span>
              </div>
            ))}
            {notes.map((n) => (
              <p key={n} className="mt-1 text-xs text-muted-foreground">
                {n}
              </p>
            ))}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </Card>
  )
}

// ── C-right. Mortgage summary card ─────────────────────────────────────────

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border/30 py-2.5 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  )
}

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
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          {isBridging ? "Bridging Summary" : "Mortgage Summary"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col">
        <SummaryRow
          label="Property value"
          value={formatCurrency(data.purchasePrice)}
        />
        <SummaryRow
          label={`Deposit (${data.depositPercentage}%)`}
          value={formatCurrency(results.depositAmount)}
        />
        <SummaryRow
          label={isBridging ? "Bridging loan" : "Loan amount"}
          value={formatCurrency(results.mortgageAmount)}
        />
        <SummaryRow label="LTV" value={`${100 - data.depositPercentage}%`} />
        {isBridging && results.bridgingLoanDetails ? (
          <>
            <SummaryRow
              label={`Rate (${results.bridgingLoanDetails.monthlyInterestRate}%/mo)`}
              value={formatCurrency(results.bridgingLoanDetails.monthlyInterest) + "/mo"}
            />
            <SummaryRow
              label={`Total interest (${results.bridgingLoanDetails.termMonths} months)`}
              value={formatCurrency(results.bridgingLoanDetails.totalInterest)}
            />
            <SummaryRow
              label={`Arrangement fee${results.bridgingLoanDetails.interestTreatment === "retained" ? " + retained interest" : ""} (at completion)`}
              value={formatCurrency(results.bridgingLoanDetails.upfrontCost ?? results.bridgingLoanDetails.arrangementFee)}
            />
            <SummaryRow
              label="Exit fee (at exit)"
              value={formatCurrency(results.bridgingLoanDetails.exitFee)}
            />
            <SummaryRow
              label="Total bridging cost"
              value={formatCurrency(results.bridgingLoanDetails.totalCost)}
            />
            {results.bridgingLoanDetails.exitLiability !== undefined && (
              <SummaryRow
                label={`Due at exit${results.bridgingLoanDetails.interestTreatment === "retained" ? "" : " (incl. rolled-up interest)"}`}
                value={formatCurrency(results.bridgingLoanDetails.exitLiability)}
              />
            )}
            <p
              role="alert"
              className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
            >
              Bridge term ends month {results.bridgingLoanDetails.termEndsMonth ?? results.bridgingLoanDetails.termMonths}: refinance or sell.
            </p>
          </>
        ) : (
          <>
            <SummaryRow
              label={`Rate (${data.mortgageType})`}
              value={formatPercent(data.interestRate)}
            />
            <SummaryRow
              label="Monthly payment"
              value={formatCurrency(results.monthlyMortgagePayment)}
            />
            <SummaryRow
              label="Annual interest"
              value={formatCurrency(results.annualMortgageCost)}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ── C-right. Monthly cash flow bar chart ───────────────────────────────────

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

  const bars = [
    { name: "Rent", value: Math.round(results.monthlyIncome), fill: "var(--chart-1)" },
    { name: "Mortgage", value: Math.round(results.monthlyMortgagePayment), fill: "var(--chart-3)" },
    { name: "Agent", value: agent, fill: "var(--chart-4)" },
    { name: "Reserve", value: reserve, fill: "var(--chart-5)" },
    { name: "Net", value: net, fill: "var(--chart-2)" },
  ].filter((b) => b.name === "Net" || b.value > 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Monthly Cash Flow
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}>
              <XAxis
                dataKey="name"
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <YAxis hide />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(value: number) => [
                  `£${value.toLocaleString()}`,
                  undefined,
                ]}
                cursor={{ fill: "var(--muted)", opacity: 0.3 }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {bars.map((b) => (
                  <Cell key={b.name} fill={b.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-between border-t border-border/50 pt-3 text-sm">
          <span className="text-muted-foreground">Net monthly</span>
          <span
            className={`text-base font-bold ${
              net >= 0 ? "text-success" : "text-destructive"
            }`}
          >
            {net >= 0 ? "+" : ""}
            {formatCurrency(net)}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

// ── C-right. "Analyse another property" CTA card ───────────────────────────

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

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardContent className="flex flex-col gap-3 py-5">
        <p className="text-sm font-semibold text-foreground">
          Analyse another property
        </p>
        <p className="text-xs text-muted-foreground">
          {credits?.isUnlimited ? (
            <>
              <Sparkles className="mr-1 inline size-3 text-primary" />
              Pro — unlimited analyses
            </>
          ) : remaining !== null ? (
            `${remaining} analys${remaining === 1 ? "is" : "es"} remaining on your plan`
          ) : (
            "Run your next deal through the analyser"
          )}
        </p>
        <Button size="sm" className="w-full gap-1.5" onClick={onNewAnalysis}>
          New analysis
          <ArrowRight className="size-3.5" />
        </Button>
        {!credits?.isUnlimited &&
          (onUpgrade ? (
            <Button
              size="sm"
              variant="outline"
              className="w-full border-primary/40 text-primary hover:bg-primary/10"
              onClick={onUpgrade}
            >
              Upgrade to Pro
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="w-full border-primary/40 text-primary hover:bg-primary/10"
              asChild
            >
              <Link href="/account#credits">Upgrade to Pro</Link>
            </Button>
          ))}
      </CardContent>
    </Card>
  )
}
