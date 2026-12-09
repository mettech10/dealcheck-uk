"use client"

/**
 * BRRRR-specific results panel — rendered from analysis-results.tsx when
 * investmentType === "brr". Shows 8 tailored displays:
 *
 *   1. Headline BRRRR metrics (recycled %, money left, uplift ratio, score)
 *   2. Deal journey timeline (acquisition → refurb → bridging → refinance)
 *   3. Cost breakdown table (all 6 phases)
 *   4. Financing breakdown (bridging vs refinance mortgage)
 *   5. BRR vs standard BTL comparison
 *   6. 5-axis deal score bars
 *   7. Verdict card
 *   8. Equity waterfall / uplift summary
 */

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ArvAssumedBadge } from "@/components/analyse/arv-assumed-badge"
import type { PropertyFormData, CalculationResults, BackendResults } from "@/lib/types"
import { GdvComparables } from "./gdv-comparables"
import type { DealPdfEvidence } from "@/lib/pdfEvidence"
import {
  formatCurrency,
  formatPercent,
} from "@/lib/calculations"
import { scoreDeal, type ScoreResult } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { bandFromTotal, scoreBadgeClass, scoreColourClass, scoreTone } from "@/lib/score-bands"
import {
  Hammer,
  Wallet,
  Building2,
  TrendingUp,
  Banknote,
  Repeat2,
  CheckCircle2,
  AlertTriangle,
  Target,
  Layers,
  RefreshCw,
  Download,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { saMonthlyCleaning, saStaysPerMonth } from "@/lib/saStays"
import { seasoningTimeline, seasoningWarnings } from "@/lib/brrrrSeasoning"

interface BRRRRResultsProps {
  data: PropertyFormData
  results: CalculationResults
  backendData?: BackendResults | null
  /** Forwarded to GdvComparables — lifts ARV comps for the Deal Package PDF. */
  onEvidence?: (partial: Partial<DealPdfEvidence>) => void
  /** The headline score from the results page, so this panel never disagrees with it. */
  scoreResult?: ScoreResult
}

export function BRRRRResults({ data, results, backendData, onEvidence, scoreResult }: BRRRRResultsProps) {
  const arv = data.arv ?? 0
  // One scorer for every surface: the same unified score as the results
  // headline (passed in), never the legacy 5-axis BRRRR scorer.
  const canonical = scoreResult ?? scoreDeal(buildScoringInput(data, results, backendData ?? undefined))
  const score = { total: canonical.total, label: bandFromTotal(canonical.total).label }

  // Phase costs (safe defaults if missing)
  const acqCost = results.brrrrAcquisitionCost ?? 0
  // Own-cash portion of the purchase: the investor's actual upfront spend
  // on the property itself (excluding SDLT/legal/survey). For bridging
  // purchases this is the non-bridged portion; for cash/mortgage it's the
  // full purchase price.
  const bridgingLoanAmount =
    data.purchaseType === "bridging-loan"
      ? data.purchasePrice * ((data.bridgingLTV ?? 70) / 100)
      : 0
  const ownCashPurchase =
    data.purchaseType === "bridging-loan"
      ? Math.round(data.purchasePrice - bridgingLoanAmount)
      : data.purchasePrice
  const refurbBudget = results.brrrrRefurbBudget ?? 0
  const refurbContingency = results.brrrrRefurbContingency ?? 0
  const refurbHolding = results.brrrrRefurbHoldingCost ?? 0
  const refurbTotal = results.brrrrRefurbTotal ?? 0
  const bridgingInt = results.brrrrBridgingInterest ?? 0
  const bridgingFees = results.brrrrBridgingFees ?? 0
  const bridgingTotal = results.brrrrBridgingTotal ?? 0
  const refArrFee = results.brrrrRefinanceArrangementFee ?? 0
  const refFees = results.brrrrRefinanceFees ?? 0
  const refinancedMortgage = results.refinancedMortgageAmount ?? 0
  const totalInvested = results.brrrrTotalCashInvested ?? 0
  const capitalReturned = results.brrrrCapitalReturned ?? 0
  const moneyLeft = results.moneyLeftInDeal ?? 0
  const moneyLeftExFees = results.moneyLeftInDealExRefinanceFees
  const refiMonths = results.brrrrMonthsToRefinance
  const timeline = seasoningTimeline(data, results)
  const seasoningNotes = seasoningWarnings(data, results)
  const recycledPct = results.brrrrCapitalRecycledPct ?? 0
  const upliftRatio = results.brrrrRefurbUpliftRatio ?? 0
  const equity = results.equityGained ?? 0
  const equityAtRefi = results.brrrrEquityAtRefinance ?? Math.max(0, (data.arv ?? 0) - refinancedMortgage)

  // ── BRRRR exit strategy (Phase-4 rental model) ──────────────────────
  const exit = data.brrrExitStrategy ?? "btl"
  const exitShort = exit === "hmo" ? "HMO" : exit === "sa" ? "SA" : "BTL"
  const exitLabel =
    exit === "hmo"
      ? "HMO (Multi-room let)"
      : exit === "sa"
      ? "Serviced Accommodation"
      : "Single-Let (BTL)"
  const exitBadgeClass = "border-border/60 bg-muted/40 text-muted-foreground"

  // Phase-4 monthly figures (post-refinance rental position)
  const p4Income = results.monthlyIncome
  const p4Mortgage = results.monthlyMortgagePayment
  const p4Running = results.monthlyRunningCosts
  const p4Cashflow = results.monthlyCashFlow
  const p4IncomeLabel =
    exit === "hmo"
      ? "Room income (rooms × rate)"
      : exit === "sa"
      ? "SA revenue (nightly × occupancy)"
      : "Monthly rent (single let)"

  // SA cost lines (sum to p4Running) — only used for the SA exit table
  const saRev = p4Income
  const saCostLines =
    exit === "sa"
      ? [
          { label: `Platform fee (${data.saPlatformFeePercent ?? 15}%)`, value: saRev * ((data.saPlatformFeePercent ?? 15) / 100) },
          { label: `Cleaning (${saStaysPerMonth(data)} stays)`, value: saMonthlyCleaning(data) },
          { label: "Utilities", value: data.saUtilitiesMonthly ?? 200 },
          { label: "Insurance (SA)", value: (data.saInsuranceAnnual ?? 800) / 12 },
          { label: `SA management (${data.saManagementFeePercent ?? 20}%)`, value: saRev * ((data.saManagementFeePercent ?? 20) / 100) },
          { label: `Maintenance (${data.saMaintenancePercent ?? 5}%)`, value: saRev * ((data.saMaintenancePercent ?? 5) / 100) },
        ]
      : []

  const verdictColor = scoreBadgeClass(score.total)

  // Browser print-to-PDF: toggle body class so @media print CSS hides
  // all non-BRRRR chrome, then call window.print(). Users save as PDF
  // via the browser's print dialog.
  const handlePrintReport = () => {
    if (typeof document === "undefined") return
    document.body.classList.add("print-brrrr")
    const cleanup = () => {
      document.body.classList.remove("print-brrrr")
      window.removeEventListener("afterprint", cleanup)
    }
    window.addEventListener("afterprint", cleanup)
    // Give the class a beat to apply before triggering print
    setTimeout(() => window.print(), 50)
  }

  return (
    <div className="space-y-6 print-brrrr-root">
      {/* ── Download report button (hidden in print) ──────────────── */}
      <div className="flex items-center justify-between gap-3 no-print">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">BRRRR Deal Report</h2>
            <Badge variant="outline" className={exitBadgeClass}>
              Exit: {exitLabel}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Print or save the below as PDF for lenders, brokers, or your JV partner.
          </p>
        </div>
        <Button
          onClick={handlePrintReport}
          variant="outline"
          size="sm"
          className="gap-2"
        >
          <Download className="size-4" />
          Download BRRRR Report
        </Button>
      </div>

      {/* ── Print-only header (visible only in print) ─────────────── */}
      <div className="hidden print:block print-header">
        <h1 className="text-2xl font-bold">BRRRR Deal Analysis Report</h1>
        <p className="text-sm text-muted-foreground">
          {data.address || "Property"} — {data.postcode} · Exit: {exitLabel} · {new Date().toLocaleDateString("en-GB")}
        </p>
      </div>

      {/* ── 1. Headline BRRRR Metrics ───────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Repeat2 className="size-5 text-primary" />
            BRRRR Headline Metrics
          </CardTitle>
          <CardDescription>
            Buy → Refurb → Rent → Refinance — key numbers at a glance
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <HeadlineTile
              label="Capital Recycled"
              value={`${recycledPct.toFixed(1)}%`}
              sub={formatCurrency(capitalReturned)}
              tone={recycledPct >= 80 ? "good" : recycledPct >= 50 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Money Left In Deal"
              value={formatCurrency(moneyLeft)}
              sub={
                moneyLeftExFees !== undefined && moneyLeftExFees !== moneyLeft
                  ? `${formatCurrency(moneyLeftExFees)} before refinance fees`
                  : "Post-refinance"
              }
              tone={moneyLeft <= 5000 ? "good" : moneyLeft <= 25000 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Refurb Uplift"
              value={`${upliftRatio.toFixed(2)}×`}
              sub="(ARV − purchase) ÷ refurb"
              tone={upliftRatio >= 2 ? "good" : upliftRatio >= 1 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="BRRRR Score"
              value={`${score.total}/100`}
              sub={score.label}
              tone={scoreTone(score.total)}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── 2. Deal Journey Timeline ────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-5 text-primary" />
            Deal Journey
          </CardTitle>
          <CardDescription>Each phase of the BRRRR cycle with its cost</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            <JourneyStep
              icon={<Wallet className="size-4" />}
              phase="1 — Acquisition"
              cost={acqCost}
              detail={
                data.purchaseType === "bridging-loan"
                  ? `Own cash ${formatCurrency(ownCashPurchase)} (purchase ${formatCurrency(data.purchasePrice)} − ${formatCurrency(bridgingLoanAmount)} bridging) + SDLT ${formatCurrency(results.sdltAmount)} + legal/survey`
                  : `Purchase ${formatCurrency(data.purchasePrice)} + SDLT ${formatCurrency(results.sdltAmount)} + legal/survey`
              }
            />
            <JourneyStep
              icon={<Hammer className="size-4" />}
              phase="2 — Refurbishment"
              cost={refurbTotal}
              detail={`Budget ${formatCurrency(refurbBudget)} + ${formatCurrency(refurbContingency)} contingency + ${formatCurrency(refurbHolding)} holding`}
            />
            {data.purchaseType === "bridging-loan" && (
              <JourneyStep
                icon={<Banknote className="size-4" />}
                phase="3 — Bridging Finance"
                cost={bridgingTotal}
                detail={`Interest ${formatCurrency(bridgingInt)} + fees ${formatCurrency(bridgingFees)}`}
              />
            )}
            <JourneyStep
              icon={<RefreshCw className="size-4" />}
              phase={`${data.purchaseType === "bridging-loan" ? "4" : "3"} — Refinance`}
              cost={refFees}
              detail={`New BTL mortgage ${formatCurrency(refinancedMortgage)}${results.brrrrRefinanceLimitedBy === "icr" ? " (capped by lender ICR)" : ""} @ ${(data.refinanceRate ?? data.interestRate).toFixed(2)}% over ${data.refinanceTermYears ?? 25}yr — arrangement & valuation fees only`}
            />
            <JourneyStep
              icon={<Target className="size-4" />}
              phase="Final — Capital Recycled"
              cost={capitalReturned}
              detail={`Pulled out ${formatCurrency(capitalReturned)} of ${formatCurrency(totalInvested)} invested — ${recycledPct.toFixed(1)}% recycled`}
              positive
            />
          </ol>
          {timeline.length > 0 && (
            <div className="mt-6 border-t pt-4">
              <p className="mb-3 text-sm font-medium">
                Timeline — refinance at month {refiMonths}
              </p>
              <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {timeline.map((m) => (
                  <li
                    key={m.key}
                    className={`rounded-md border p-3 text-xs ${m.key === "bridge-end" ? "border-amber-500/50 bg-amber-500/5" : ""}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-sm">{m.label}</span>
                      <span className="text-muted-foreground">Month {m.month}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{m.detail}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {seasoningNotes.length > 0 && (
            <ul className="mt-4 space-y-2">
              {seasoningNotes.map((w) => (
                <li
                  key={w.key}
                  className={`flex gap-2 rounded-md border p-3 text-xs ${w.tone === "warn" ? "border-amber-500/50 bg-amber-500/5 text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
                >
                  {w.tone === "warn" && <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />}
                  <span>{w.text}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* ── 3. Cost Breakdown Table ─────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle>Phase-by-Phase Cost Breakdown</CardTitle>
          <CardDescription>Every pound that enters and exits the deal</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-sm">
              <tbody>
                <SectionRow title="Phase 1 — Acquisition" />
                {data.purchaseType === "bridging-loan" ? (
                  <>
                    <Row label="Purchase price (gross)" value={data.purchasePrice} muted />
                    <Row label={`Bridging loan (${data.bridgingLTV ?? 70}% LTV)`} value={-bridgingLoanAmount} muted />
                    <Row label="Own cash purchase" value={ownCashPurchase} />
                  </>
                ) : (
                  <Row label="Purchase price" value={data.purchasePrice} />
                )}
                <Row label="SDLT" value={results.sdltAmount} />
                <Row label="Legal fees" value={data.legalFees} />
                <Row label="Survey" value={data.surveyCosts} />
                <Row label="Phase 1 total" value={acqCost} bold />

                <SectionRow title="Phase 2 — Refurbishment" />
                <Row label="Refurb budget" value={refurbBudget} />
                <Row
                  label={`Contingency (${data.refurbContingencyPercent ?? 10}%)`}
                  value={refurbContingency}
                />
                <Row
                  label={`Holding costs (${results.brrrrHoldingMonths ?? data.refurbHoldingMonths ?? 0} mo)`}
                  value={refurbHolding}
                />
                <Row label="Phase 2 total" value={refurbTotal} bold />

                {data.purchaseType === "bridging-loan" && (
                  <>
                    <SectionRow title="Phase 3 — Bridging Finance" />
                    <Row
                      label={
                        results.brrrrBridgingInterestMonths !== undefined
                          ? `Bridging interest (${results.brrrrBridgingInterestMonths} mo)`
                          : "Bridging interest"
                      }
                      value={bridgingInt}
                    />
                    <Row label="Arrangement + exit fees" value={bridgingFees} />
                    <Row label="Phase 3 total" value={bridgingTotal} bold />
                  </>
                )}

                <SectionRow title="Phase — Refinance Fees" />
                <Row
                  label={`Arrangement fee (${data.refinanceArrangementFeePercent ?? 1}%)`}
                  value={refArrFee}
                />
                <Row
                  label="Valuation fee"
                  value={data.refinanceValuationFee ?? 0}
                />
                <Row label="Refinance fees total" value={refFees} bold />

                <SectionRow title="Capital Summary" highlight />
                <Row label="Total cash invested" value={totalInvested} bold />
                <Row
                  label="Refinanced mortgage"
                  value={refinancedMortgage}
                  sub={`${data.refinanceLTV ?? 75}% LTV on ${formatCurrency(arv)} ARV`}
                />
                <Row label="Capital returned" value={capitalReturned} />
                <Row label="Money left in deal" value={moneyLeft} bold />
                {moneyLeftExFees !== undefined && (
                  <Row
                    label="Money left in deal, before refinance fees"
                    value={moneyLeftExFees}
                    muted
                  />
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ── 4. Financing Breakdown ──────────────────────────────────── */}
      <div className="grid gap-4 md:grid-cols-2">
        {data.purchaseType === "bridging-loan" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Banknote className="size-4 text-amber-500" />
                Bridging Loan
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm space-y-2">
              <KV label="LTV" value={`${data.bridgingLTV ?? 70}%`} />
              <KV label="Monthly rate" value={`${data.bridgingMonthlyRate ?? 0}%`} />
              <KV label="Term" value={`${data.bridgingTermMonths ?? 0} months`} />
              {results.brrrrBridgingInterestMonths !== undefined && (
                <KV label="Interest charged for" value={`${results.brrrrBridgingInterestMonths} months`} />
              )}
              <KV label="Total interest" value={formatCurrency(bridgingInt)} />
              <KV label="Arrangement + exit" value={formatCurrency(bridgingFees)} />
              <KV label="Total cost" value={formatCurrency(bridgingTotal)} bold />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              Refinance Mortgage
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-2">
            <KV label="ARV" value={formatCurrency(arv)} />
            <KV label="LTV" value={`${data.refinanceLTV ?? 75}%`} />
            <KV label="New loan" value={formatCurrency(refinancedMortgage)} />
            {results.brrrrRefinanceLimitedBy === "icr" && results.brrrrRefinanceLoanByLtv != null && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs leading-relaxed">
                <p className="font-medium">
                  Refinance limited by ICR: loan {formatCurrency(refinancedMortgage)} (vs{" "}
                  {formatCurrency(results.brrrrRefinanceLoanByLtv)} at {data.refinanceLTV ?? 75}% LTV)
                </p>
                {results.brrrrRefinanceRentForLtvLoan != null && (
                  <p className="text-muted-foreground">
                    Rent of {formatCurrency(results.brrrrRefinanceRentForLtvLoan)}/mo would unlock the full LTV loan.
                  </p>
                )}
              </div>
            )}
            {(results.brrrrRefinanceShortfall ?? 0) > 0 && (
              <p className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs leading-relaxed">
                The new loan doesn&apos;t clear the purchase finance: you would top up{" "}
                {formatCurrency(results.brrrrRefinanceShortfall ?? 0)} in cash, which is included in money left in.
              </p>
            )}
            {results.brrrrRefinanceLimitedBy === "ltv" && results.brrrrRefinanceLoanByIcr != null && (
              <KV label="Limited by" value={`LTV (ICR allows ${formatCurrency(results.brrrrRefinanceLoanByIcr)})`} />
            )}
            <KV label="Rate" value={`${(data.refinanceRate ?? data.interestRate).toFixed(2)}%`} />
            <KV label="Term" value={`${data.refinanceTermYears ?? 25} years`} />
            <KV
              label="Monthly payment"
              value={formatCurrency(results.monthlyMortgagePayment)}
              bold
            />
          </CardContent>
        </Card>
      </div>

      {/* ── 4b. Phase 4 — Rental Income & Costs (exit-specific) ───────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="size-5 text-primary" />
            Phase 4 — Rental Position ({exitShort})
          </CardTitle>
          <CardDescription>
            {exit === "sa"
              ? "Post-refinance the property runs as serviced accommodation — nightly revenue net of platform, cleaning, utilities and management."
              : exit === "hmo"
              ? "Post-refinance the property is let as an HMO — room income net of management, maintenance, insurance, bills and the amortised HMO licence."
              : "Post-refinance the property is a single-let BTL — monthly rent net of management, maintenance, insurance and other running costs."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-sm">
              <tbody>
                <Row label={p4IncomeLabel} value={p4Income} bold />
                {exit === "sa" ? (
                  saCostLines.map((l) => (
                    <Row key={l.label} label={l.label} value={-Math.round(l.value)} muted />
                  ))
                ) : (
                  <Row
                    label={
                      exit === "hmo"
                        ? "Operating costs (mgmt, maint, insurance, bills, licence)"
                        : "Operating costs (mgmt, maint, insurance, bills)"
                    }
                    value={-Math.round(p4Running)}
                    muted
                  />
                )}
                {exit === "sa" && (
                  <Row label="Total operating costs" value={-Math.round(p4Running)} />
                )}
                <Row
                  label="Refinanced mortgage payment"
                  value={-Math.round(p4Mortgage)}
                  muted
                />
                <Row label="Net monthly cashflow" value={p4Cashflow} bold highlight />
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            All figures monthly. Net cashflow = rental income − operating costs −
            refinanced mortgage.
          </p>
        </CardContent>
      </Card>

      {/* ── 5. BRR vs Standard BTL ──────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle>BRRRR (→ {exitShort}) vs Standard BTL</CardTitle>
          <CardDescription>
            {exit === "btl"
              ? "What this deal looks like when you refinance the uplift vs buying at market value"
              : `Your BRRRR deal exits to ${exitLabel}. Compared with simply buying a standard single-let BTL at market value.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <ComparisonTile
              title="Standard BTL (no refurb)"
              capital={results.totalPurchaseCost}
              monthlyCF={results.monthlyCashFlow - (refurbTotal > 0 ? 0 : 0)}
              note="Capital stays in the deal"
              highlight={false}
            />
            <ComparisonTile
              title="BRRRR (refinance out)"
              capital={moneyLeft}
              monthlyCF={results.monthlyCashFlow}
              note={`${recycledPct.toFixed(0)}% recycled — roll into next deal`}
              highlight
            />
          </div>
        </CardContent>
      </Card>

      {/* ── 7. Verdict Card ─────────────────────────────────────────── */}
      <Card>
        <CardContent className="py-5">
          <div className="flex items-start gap-3">
            <div className={`mt-0.5 shrink-0 ${scoreColourClass(score.total)}`}>
              {scoreTone(score.total) === "good" ? (
                <CheckCircle2 className="size-5" />
              ) : (
                <AlertTriangle className="size-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-3">
                <h3 className="text-base font-semibold">
                  {score.label} BRRRR Deal → {exitShort}
                </h3>
                <Badge variant="outline" className={verdictColor}>
                  {score.total}/100
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {verdictCopy(score.total, recycledPct, moneyLeft, upliftRatio)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── 8. Equity / Uplift Summary ──────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-5 text-primary" />
            Equity &amp; Uplift
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ArvAssumedBadge data={data} className="mb-3" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <HeadlineTile
              label="Purchase Price"
              value={formatCurrency(data.purchasePrice)}
              sub="Your entry"
              tone="neutral"
            />
            <HeadlineTile
              label="After Repair Value"
              value={formatCurrency(arv)}
              sub={data.arvBasis ? `Basis: ${data.arvBasis}` : undefined}
              tone="neutral"
            />
            <HeadlineTile
              label="Equity at Refinance"
              value={formatCurrency(equityAtRefi)}
              sub="ARV − new mortgage"
              tone={equityAtRefi > 0 ? "good" : "bad"}
            />
            <HeadlineTile
              label="Equity Gained"
              value={formatCurrency(equity)}
              sub="Forced appreciation (net of refurb)"
              tone={equity > 0 ? "good" : "bad"}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── ARV Comparable Sales (Land Registry + Rightmove) ──────────── */}
      <GdvComparables
        heading="ARV Comparable Sales"
        subheading="Recent sales supporting your After-Repair Value"
        postcode={data.postcode}
        propertyType={data.propertyTypeDetail ?? data.propertyType}
        bedrooms={data.bedrooms}
        floorSizeM2={data.sqft ? data.sqft / 10.7639 : null}
        isNewBuild
        backendData={backendData}
        onEvidence={onEvidence}
      />
    </div>
  )
}

// ── helpers ────────────────────────────────────────────────────────────

function HeadlineTile({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: string
  sub?: string
  tone: "good" | "ok" | "bad" | "neutral"
}) {
  // Values stay neutral for a professional read; a small status dot carries
  // the good/ok/bad signal instead of colouring the number itself.
  const dotClass =
    tone === "good"
      ? "bg-success"
      : tone === "bad"
      ? "bg-destructive"
      : tone === "ok"
      ? "bg-warning"
      : null
  return (
    <div className="rounded-md border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
        {dotClass && <span className={`size-1.5 rounded-full ${dotClass}`} />}
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold text-foreground">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  )
}

function JourneyStep({
  icon,
  phase,
  cost,
  detail,
  positive = false,
}: {
  icon: React.ReactNode
  phase: string
  cost: number
  detail: string
  positive?: boolean
}) {
  return (
    <li className="flex gap-3">
      <div
        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${positive ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}
      >
        {icon}
      </div>
      <div className="flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-medium text-sm">{phase}</span>
          <span
            className={`text-sm font-semibold ${positive ? "text-success" : ""}`}
          >
            {positive ? "+" : ""}
            {formatCurrency(cost)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
    </li>
  )
}

function SectionRow({ title, highlight = false }: { title: string; highlight?: boolean }) {
  return (
    <tr className={highlight ? "bg-primary/10" : "bg-muted/40"}>
      <td
        colSpan={2}
        className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide"
      >
        {title}
      </td>
    </tr>
  )
}

function Row({
  label,
  value,
  bold = false,
  sub,
  muted = false,
  highlight = false,
}: {
  label: string
  value: number
  bold?: boolean
  sub?: string
  muted?: boolean
  highlight?: boolean
}) {
  const muteClass = muted ? "text-muted-foreground" : ""
  const rowClass = highlight ? "border-t bg-primary/5" : "border-t"
  return (
    <tr className={rowClass}>
      <td className={`px-3 py-2 ${muteClass}`}>
        <div className={bold ? "font-medium" : ""}>{label}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </td>
      <td className={`px-3 py-2 text-right tabular-nums ${bold ? "font-semibold" : ""} ${highlight && value >= 0 ? "text-success" : ""} ${muteClass}`}>
        {formatCurrency(value)}
      </td>
    </tr>
  )
}

function KV({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={bold ? "font-semibold" : ""}>{value}</span>
    </div>
  )
}

function ComparisonTile({
  title,
  capital,
  monthlyCF,
  note,
  highlight,
}: {
  title: string
  capital: number
  monthlyCF: number
  note: string
  highlight: boolean
}) {
  return (
    <div
      className={`rounded-md border p-4 ${highlight ? "border-primary/40 bg-primary/5" : ""}`}
    >
      <div className="text-sm font-medium mb-2">{title}</div>
      <div className="space-y-1 text-sm">
        <KV label="Capital committed" value={formatCurrency(capital)} />
        <KV label="Monthly cashflow" value={formatCurrency(monthlyCF)} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function verdictCopy(
  total: number,
  recycled: number,
  moneyLeft: number,
  uplift: number
): string {
  switch (bandFromTotal(total).label) {
    case "Exceptional":
      return `Exceptional BRRRR: ${recycled.toFixed(0)}% of capital recycled with only ${formatCurrency(moneyLeft)} left in the deal. A ${uplift.toFixed(2)}× refurb uplift plus strong cashflow means this is a repeatable, scaling-friendly deal.`
    case "Good Deal":
      return `Strong BRRRR numbers. ${formatCurrency(moneyLeft)} left in the deal and ${recycled.toFixed(0)}% recycled puts you in position to refinance and redeploy. Check refurb quotes and refinance LTV assumptions before committing.`
    case "Fair Deal":
      return `Workable but not exceptional. ${formatCurrency(moneyLeft)} stays in the deal. Push refurb efficiency, re-quote the refinance at a realistic ARV, and trim void months to improve recycling.`
    case "Marginal":
    case "Weak Deal":
      return `Marginal. Either the refurb uplift is too thin, capital recycling is weak, or post-refinance cashflow is tight. Re-evaluate the purchase price or ARV before proceeding.`
  }
  return `This deal fails BRRRR fundamentals — refurb uplift, capital recycling, and cashflow are all below target. Consider switching strategy or renegotiating the purchase.`
}
