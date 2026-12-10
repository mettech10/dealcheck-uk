"use client"

/**
 * Flip-specific results panel — rendered from analysis-results.tsx when
 * investmentType === "flip". Mirrors brrrr-results.tsx in structure but
 * shows Flip-tailored displays:
 *
 *   1. 8 headline tiles (pre-tax, post-tax, ROI, score, ARV, capital,
 *      tax, timeline)
 *   2. Deal journey timeline (acquisition → refurb → holding → finance
 *      → exit → profit → tax → take-home)
 *   3. Phase-by-phase cost breakdown table
 *   4. 70% rule check panel (simple + strict MAO vs purchase)
 *   5. Strategy comparison (Flip vs Keep-as-BTL)
 *   6. 5-axis deal-score bars
 *   7. Verdict card with tailored copy
 *   8. Sensitivity sliders — ARV / refurb / holding months, live re-calc
 *
 * The print scaffolding (.print-flip-root) uses the same CSS hooks as
 * BRRRR — see app/globals.css.
 */

import { useMemo, useState } from "react"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ArvAssumedBadge } from "@/components/analyse/arv-assumed-badge"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import type { PropertyFormData, CalculationResults, BackendResults } from "@/lib/types"
import {
  formatCurrency,
  calculateAll,
} from "@/lib/calculations"
import { scoreDeal, type ScoreResult } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import {
  bandFromTotal,
  scoreBadgeClass,
  scoreBorderClass,
  scoreColourClass,
  scoreTone,
} from "@/lib/score-bands"
import { GdvComparables } from "./gdv-comparables"
import type { DealPdfEvidence } from "@/lib/pdfEvidence"
import { flipSensitivities } from "@/lib/flipSensitivity"
import { BADGES_OF_TRADE_URL, UK_PERSONAL_TAX } from "@/lib/params/uk-personal-tax"
import {
  Hammer,
  Wallet,
  TrendingUp,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Target,
  Layers,
  Download,
  Home,
  Scale,
  SlidersHorizontal,
  Calendar,
  Receipt,
  Tag,
} from "lucide-react"

interface FlipResultsProps {
  data: PropertyFormData
  results: CalculationResults
  backendData?: BackendResults | null
  /** Forwarded to GdvComparables — lifts ARV comps for the Deal Package PDF. */
  onEvidence?: (partial: Partial<DealPdfEvidence>) => void
  /** The headline score from the results page. Shown while the sliders sit
   *  at the entered values so this panel never disagrees with it. */
  scoreResult?: ScoreResult
}

const TAX_NAME = {
  ct: "Corporation Tax",
  income: "Income Tax + Class 4 NIC",
  cgt: "Capital Gains Tax",
} as const
const TAX_SHORT = { ct: "Corporation Tax", income: "Income Tax + NIC", cgt: "CGT" } as const

export function FlipResults({ data, results, backendData, onEvidence, scoreResult }: FlipResultsProps) {
  const arv = data.arv ?? 0

  // ── Sensitivity slider state (centres on user inputs) ───────────
  const [arvOverride, setArvOverride] = useState(arv)
  const [refurbOverride, setRefurbOverride] = useState(
    data.refurbishmentBudget || 0,
  )
  const [holdingOverride, setHoldingOverride] = useState(
    data.flipHoldingMonths ?? 6,
  )

  // Recompute only when slider values differ from form values.
  const sensitivityDirty =
    arvOverride !== arv ||
    refurbOverride !== (data.refurbishmentBudget || 0) ||
    holdingOverride !== (data.flipHoldingMonths ?? 6)

  const sensitivityResults = useMemo<CalculationResults>(() => {
    if (!sensitivityDirty) return results
    return calculateAll({
      ...data,
      arv: arvOverride,
      refurbishmentBudget: refurbOverride,
      flipHoldingMonths: holdingOverride,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    arvOverride,
    refurbOverride,
    holdingOverride,
    sensitivityDirty,
  ])

  // Values for rendering — always use sensitivity results so sliders are live.
  const r = sensitivityResults
  // One scorer for every surface: the unified multi-factor scorer, re-run on
  // the slider scenario when the sliders move.
  const liveScore = useMemo<ScoreResult>(() => {
    if (!sensitivityDirty) {
      return scoreResult ?? scoreDeal(buildScoringInput(data, results, backendData ?? undefined))
    }
    return scoreDeal(
      buildScoringInput(
        { ...data, arv: arvOverride, refurbishmentBudget: refurbOverride, flipHoldingMonths: holdingOverride },
        r,
        backendData ?? undefined,
      ),
    )
  }, [sensitivityDirty, scoreResult, data, results, backendData, arvOverride, refurbOverride, holdingOverride, r])
  const score = liveScore.total
  const scoreLabel = bandFromTotal(score).label

  // ── Headline numbers ────────────────────────────────────────────
  const preTax = r.flipPreTaxProfit ?? 0
  const postTax = r.flipPostTaxProfit ?? 0
  const postTaxROI = r.flipPostTaxROI ?? 0
  const capitalInvested = r.flipTotalCapitalInvested ?? 0
  const taxLiability = r.flipTaxLiability ?? 0
  const taxType = r.flipTaxType ?? "cgt"
  const taxName = TAX_NAME[taxType]
  const taxShort = TAX_SHORT[taxType]
  const projectMonths = r.flipTotalProjectMonths ?? 0
  const annualisedROI = r.flipAnnualisedROI
  const profitOnCost = r.flipProfitOnCostPct ?? 0
  const breakEven = r.flipBreakEvenPrice ?? 0
  const marginOfSafety = r.flipMarginOfSafetyPct ?? 0
  // Fixed stress table on the user's inputs (sliders below explore freely).
  const stressRows = useMemo(() => flipSensitivities(data, results), [data, results])

  const acqCost = r.flipAcquisitionCost ?? 0
  const refurbBudget = r.flipRefurbBudget ?? 0
  const refurbContingency = r.flipRefurbContingency ?? 0
  const refurbTotal = r.flipRefurbTotal ?? 0
  const holdingTotal = r.flipHoldingCostsTotal ?? 0
  const monthlyHolding = r.flipMonthlyHoldingCost ?? 0
  const financeTotal = r.flipFinanceTotal ?? 0
  const agentFee = r.flipAgentFee ?? 0
  const saleLegal = data.flipSaleLegalFees ?? 0
  const marketing = r.flipMarketingCosts ?? 0
  const exitTotal = r.flipExitCostsTotal ?? 0

  const simpleMAO = r.flipSimpleMAO ?? 0
  const strictMAO = r.flipStrictMAO ?? 0
  const passesSimple = r.flipPassesSimple70 ?? false
  const passesStrict = r.flipPassesStrict70 ?? false
  const percentOfARV = r.flipPercentOfARV ?? 0

  const verdictColor = scoreBadgeClass(score)

  // ── Print → browser save-as-PDF ─────────────────────────────────
  const handlePrintReport = () => {
    if (typeof document === "undefined") return
    document.body.classList.add("print-flip")
    const cleanup = () => {
      document.body.classList.remove("print-flip")
      window.removeEventListener("afterprint", cleanup)
    }
    window.addEventListener("afterprint", cleanup)
    setTimeout(() => window.print(), 50)
  }

  return (
    <div className="space-y-16 print-flip-root print:space-y-6">
      {/* ── Download report button (hidden in print) ──────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-semibold">Flip Deal Report</h2>
          <p className="text-xs text-muted-foreground">
            Print or save the below as PDF — the full Flip Deal Pack.
          </p>
        </div>
        <Button
          onClick={handlePrintReport}
          variant="outline"
          size="sm"
          className="gap-2"
        >
          <Download className="size-4" />
          Download Flip Report
        </Button>
      </div>

      {/* ── Print-only cover / executive summary ──────────────────── */}
      <div className="hidden print:block print-header space-y-3">
        <div>
          <h1 className="text-2xl font-bold">Flip Deal Pack</h1>
          <p className="text-sm text-muted-foreground">
            {data.address || "Property"} — {data.postcode} ·{" "}
            {new Date().toLocaleDateString("en-GB")}
          </p>
        </div>
        <div className="min-w-0 border-t border-border pt-3">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide">
            Executive Summary
          </h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Purchase price</span>
              <span>{formatCurrency(data.purchasePrice)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">After Repair Value</span>
              <span>{formatCurrency(arvOverride)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Refurb (incl. contingency)</span>
              <span>{formatCurrency(refurbTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total capital invested</span>
              <span>{formatCurrency(capitalInvested)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Pre-tax profit</span>
              <span>{formatCurrency(preTax)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {taxName}
              </span>
              <span>{formatCurrency(taxLiability)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Take-home (post-tax)</span>
              <span>{formatCurrency(postTax)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Post-tax ROI</span>
              <span>{postTaxROI.toFixed(1)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Project duration</span>
              <span>{projectMonths} months</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Deal score</span>
              <span>
                {score}/100 — {scoreLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── 1. Headline Metrics (8 tiles) ──────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tag className="size-5 text-primary" />
            Flip Headline Metrics
          </CardTitle>
          <CardDescription>
            Buy → Refurb → Sell — the numbers that decide the deal
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ArvAssumedBadge data={data} className="mb-3" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <HeadlineTile
              label="Pre-Tax Profit"
              value={formatCurrency(preTax)}
              sub="Before CGT / CT"
              tone={preTax >= 30000 ? "good" : preTax >= 10000 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Post-Tax Profit"
              value={formatCurrency(postTax)}
              sub="Take-home"
              tone={postTax >= 25000 ? "good" : postTax >= 8000 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Post-Tax ROI"
              value={`${postTaxROI.toFixed(1)}%`}
              sub="On capital invested"
              tone={postTaxROI >= 20 ? "good" : postTaxROI >= 10 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Flip Score"
              value={`${score}/100`}
              sub={scoreLabel}
              tone={scoreTone(score)}
            />
            <HeadlineTile
              label="After Repair Value"
              value={formatCurrency(arvOverride)}
              sub={
                sensitivityDirty && arvOverride !== arv
                  ? `adj. from ${formatCurrency(arv)}`
                  : data.arvBasis
                    ? `Basis: ${data.arvBasis}`
                    : "Sale price"
              }
              tone="neutral"
            />
            <HeadlineTile
              label="Capital Invested"
              value={formatCurrency(capitalInvested)}
              sub="Cash out of pocket"
              tone="neutral"
            />
            <HeadlineTile
              label={taxName}
              value={formatCurrency(taxLiability)}
              sub={`${(r.flipTaxRateUsed ?? 0).toFixed(0)}% rate`}
              tone="neutral"
            />
            <HeadlineTile
              label="Project Timeline"
              value={`${projectMonths} mo`}
              sub="Purchase → sale complete"
              tone={projectMonths <= 6 ? "good" : projectMonths <= 12 ? "ok" : "bad"}
            />
          </div>

          {/* ── Return, cost and break-even strip (P3-14) ─────────── */}
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
            <HeadlineTile
              label="Annualised ROI"
              value={annualisedROI === undefined ? "—" : `${annualisedROI.toFixed(1)}%/yr`}
              sub={`Post-tax ROI compounded over ${projectMonths} mo`}
              tone={annualisedROI === undefined ? "neutral" : annualisedROI >= 20 ? "good" : annualisedROI >= 10 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Profit on Cost"
              value={`${profitOnCost.toFixed(1)}%`}
              sub={`Pre-tax on ${formatCurrency(r.flipTotalProjectCost ?? 0)} total cost`}
              tone={profitOnCost >= 20 ? "good" : profitOnCost >= 10 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Break-even Sale Price"
              value={formatCurrency(breakEven)}
              sub="£0 pre-tax profit after all costs"
              tone={breakEven <= arvOverride ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Margin of Safety"
              value={`${marginOfSafety.toFixed(1)}%`}
              sub="ARV can fall this far before a loss"
              tone={marginOfSafety >= 15 ? "good" : marginOfSafety >= 5 ? "ok" : "bad"}
            />
            <HeadlineTile
              label="Monthly Holding Burn"
              value={formatCurrency(monthlyHolding)}
              sub={`× ${r.flipHoldingMonths ?? 0} months of carry`}
              tone="neutral"
            />
          </div>
        </CardContent>
      </Card>

      {/* ── 2. Deal Journey ─────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-5 text-primary" />
            Deal Journey
          </CardTitle>
          <CardDescription>
            Every phase of the flip with its net cash effect
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            <JourneyStep
              icon={<Wallet className="size-4" />}
              phase="1 — Acquisition"
              cost={acqCost}
              detail={`Purchase ${formatCurrency(data.purchasePrice)} + SDLT ${formatCurrency(r.sdltAmount)} + legal/survey`}
            />
            <JourneyStep
              icon={<Hammer className="size-4" />}
              phase="2 — Refurbishment"
              cost={refurbTotal}
              detail={`Budget ${formatCurrency(refurbBudget)} + ${formatCurrency(refurbContingency)} contingency (${data.refurbContingencyPercent ?? 10}%)`}
            />
            <JourneyStep
              icon={<Home className="size-4" />}
              phase="3 — Holding"
              cost={holdingTotal}
              detail={`${formatCurrency(monthlyHolding)}/mo × ${r.flipHoldingMonths ?? 0} months (council tax, insurance, utilities${(data.flipServiceChargeMonthly ?? 0) > 0 ? ", service charge" : ""})`}
            />
            {financeTotal > 0 && (
              <JourneyStep
                icon={<Banknote className="size-4" />}
                phase="4 — Finance"
                cost={financeTotal}
                detail={
                  data.purchaseType === "bridging-loan"
                    ? `Bridging interest + arrangement + exit fees over ${r.flipHoldingMonths ?? 0} months`
                    : `Mortgage payments × ${r.flipHoldingMonths ?? 0} months held`
                }
              />
            )}
            <JourneyStep
              icon={<Tag className="size-4" />}
              phase={`${financeTotal > 0 ? "5" : "4"} — Exit`}
              cost={exitTotal}
              detail={`Agent ${formatCurrency(agentFee)} (${(data.flipAgentFeePercent ?? 1.5).toFixed(1)}%) + sale legal ${formatCurrency(saleLegal)} + marketing ${formatCurrency(marketing)}`}
            />
            <JourneyStep
              icon={<TrendingUp className="size-4" />}
              phase="Pre-tax profit"
              cost={preTax}
              detail={`${formatCurrency(arvOverride)} sale − all costs`}
              positive={preTax > 0}
            />
            <JourneyStep
              icon={<Receipt className="size-4" />}
              phase={`Tax (${taxShort})`}
              cost={taxLiability}
              detail={
                taxType === "ct"
                  ? `${r.flipTaxRateUsed ?? 25}% CT on ${formatCurrency(r.flipTaxableGain ?? 0)} profit`
                  : taxType === "income"
                    ? `${formatCurrency(r.flipIncomeTax ?? 0)} Income Tax + ${formatCurrency(r.flipClass4Nic ?? 0)} Class 4 NIC on ${formatCurrency(r.flipTaxableGain ?? 0)} trading profit`
                    : `${r.flipTaxRateUsed ?? 24}% CGT on ${formatCurrency(r.flipTaxableGain ?? 0)} taxable gain (after £${data.flipCGTAllowanceRemaining ?? 3000} allowance)`
              }
            />
            <JourneyStep
              icon={<Target className="size-4" />}
              phase="Take-home profit"
              cost={postTax}
              detail={`${formatCurrency(postTax)} post-tax on ${formatCurrency(capitalInvested)} capital — ${postTaxROI.toFixed(1)}% ROI`}
              positive={postTax > 0}
            />
          </ol>
        </CardContent>
      </Card>

      {/* ── 3. Cost Breakdown Table ─────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle>Phase-by-Phase Cost Breakdown</CardTitle>
          <CardDescription>
            Every pound from purchase to sale
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                <SectionRow title="Phase 1 — Acquisition" />
                <Row label="Purchase price" value={data.purchasePrice} />
                <Row label="SDLT" value={r.sdltAmount} />
                <Row label="Legal fees" value={data.legalFees} />
                <Row label="Survey" value={data.surveyCosts} />
                <Row label="Phase 1 total" value={acqCost} bold />

                <SectionRow title="Phase 2 — Refurbishment" />
                <Row label="Refurb budget" value={refurbBudget} />
                <Row
                  label={`Contingency (${data.refurbContingencyPercent ?? 10}%)`}
                  value={refurbContingency}
                />
                <Row label="Phase 2 total" value={refurbTotal} bold />

                <SectionRow title="Phase 3 — Holding" />
                <Row
                  label={`Council tax / insurance / utilities${(data.flipServiceChargeMonthly ?? 0) > 0 ? " / service" : ""}`}
                  value={monthlyHolding}
                  sub={`per month × ${r.flipHoldingMonths ?? 0} months`}
                />
                <Row label="Phase 3 total" value={holdingTotal} bold />

                {financeTotal > 0 && (
                  <>
                    <SectionRow title="Phase 4 — Finance" />
                    {data.purchaseType === "bridging-loan" &&
                      r.bridgingLoanDetails && (
                        <>
                          <Row
                            label="Bridging interest"
                            value={r.bridgingLoanDetails.totalInterest}
                          />
                          <Row
                            label="Arrangement + exit fees"
                            value={
                              r.bridgingLoanDetails.arrangementFee +
                              r.bridgingLoanDetails.exitFee
                            }
                          />
                        </>
                      )}
                    {data.purchaseType === "mortgage" && (
                      <Row
                        label={`Mortgage payments × ${r.flipHoldingMonths ?? 0} mo`}
                        value={financeTotal}
                      />
                    )}
                    <Row label="Phase 4 total" value={financeTotal} bold />
                  </>
                )}

                <SectionRow title="Phase — Exit" />
                <Row
                  label={`Agent fee (${(data.flipAgentFeePercent ?? 1.5).toFixed(1)}% of ARV)`}
                  value={agentFee}
                />
                <Row label="Sale legal" value={saleLegal} />
                <Row label="Marketing" value={marketing} />
                <Row label="Exit total" value={exitTotal} bold />

                <SectionRow title="Result" highlight />
                <Row label="Sale proceeds (ARV)" value={arvOverride} bold />
                <Row
                  label="Total costs"
                  value={arvOverride - preTax}
                  sub="Acquisition + refurb + holding + finance + exit"
                />
                <Row label="Pre-tax profit" value={preTax} bold />
                <Row
                  label={`Tax (${taxShort})`}
                  value={taxLiability}
                />
                <Row label="Post-tax profit" value={postTax} bold />
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ── 4. 70% Rule Check ───────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale className="size-5 text-primary" />
            70% Rule Check
          </CardTitle>
          <CardDescription>
            Classic flipper test — keep the purchase price low enough that
            the spread absorbs refurb, costs, and still delivers margin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="min-w-0 border-t border-border pt-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                Purchase vs ARV
              </div>
              <div
                className={`mt-1 text-xl font-semibold ${percentOfARV <= 70 ? "text-green-600" : "text-red-600"}`}
              >
                {percentOfARV.toFixed(1)}%
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {formatCurrency(data.purchasePrice)} of {formatCurrency(arvOverride)}
              </div>
            </div>
            <div className="min-w-0 border-t border-border pt-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                Simple MAO
              </div>
              <div
                className={`mt-1 text-xl font-semibold ${passesSimple ? "text-green-600" : "text-red-600"}`}
              >
                {formatCurrency(simpleMAO)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                ARV × 70% − refurb
              </div>
            </div>
            <div className="min-w-0 border-t border-border pt-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                Strict MAO
              </div>
              <div
                className={`mt-1 text-xl font-semibold ${passesStrict ? "text-green-600" : "text-red-600"}`}
              >
                {formatCurrency(strictMAO)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                ARV × 70% − all non-purchase costs
              </div>
            </div>
          </div>

          <div
            className={`border-l-2 py-1 pl-3 text-sm ${
              passesStrict
                ? "border-success"
                : passesSimple
                  ? "border-warning"
                  : "border-destructive"
            }`}
          >
            {passesStrict ? (
              <span className="text-green-700 dark:text-green-400">
                <strong>Passes strict 70% rule.</strong> Purchase is{" "}
                {formatCurrency(strictMAO - data.purchasePrice)} below the
                strict MAO — plenty of margin for cost overruns.
              </span>
            ) : passesSimple ? (
              <span className="text-amber-700 dark:text-amber-400">
                <strong>Passes simple 70% rule but not strict.</strong> You'd
                need {formatCurrency(data.purchasePrice - strictMAO)} of
                either price cut or cost savings to have a comfortable
                margin.
              </span>
            ) : (
              <span className="text-red-700 dark:text-red-400">
                <strong>Fails the 70% rule.</strong> You're paying{" "}
                {formatCurrency(data.purchasePrice - simpleMAO)} above simple
                MAO — costs will likely wipe out the profit. Either push the
                ARV (verify comps), cut refurb, or walk.
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── 5. Strategy comparison — Flip vs BTL vs BRRRR ───────────── */}
      <Card>
        <CardHeader>
          <CardTitle>Flip vs BTL vs BRRRR</CardTitle>
          <CardDescription>
            Three exit strategies compared at the same ARV — choose the one that suits your goals
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <ComparisonTile
              title="Flip (sell at ARV)"
              lines={[
                { k: "Sale price", v: formatCurrency(arvOverride) },
                { k: "Pre-tax profit", v: formatCurrency(preTax) },
                { k: "Tax", v: formatCurrency(taxLiability) },
                { k: "Take-home", v: formatCurrency(postTax), bold: true },
                { k: "ROI on capital", v: `${postTaxROI.toFixed(1)}%` },
              ]}
              note="One-off gain — capital + profit recycled into next deal."
              highlight
            />
            <ComparisonTile
              title="Keep as BTL (refinance)"
              lines={[
                {
                  k: "Refinance @ 75% LTV",
                  v: formatCurrency(Math.round(arvOverride * 0.75)),
                },
                {
                  k: "Equity retained",
                  v: formatCurrency(
                    Math.max(0, arvOverride - Math.round(arvOverride * 0.75)),
                  ),
                },
                {
                  k: "Min rent to break even",
                  v: formatCurrency(
                    Math.round(
                      (arvOverride * 0.75 * ((data.refinanceRate ?? 5.5) / 100)) / 12 +
                        arvOverride * 0.75 / ((data.refinanceTermYears ?? 25) * 12),
                    ),
                  ),
                },
                { k: "Capital remaining", v: formatCurrency(capitalInvested) },
              ]}
              note="Ongoing income asset — compare local rental yield before deciding."
              highlight={false}
            />
            <ComparisonTile
              title="BRRRR (refi + recycle)"
              lines={[
                {
                  k: "Refinance @ 75% LTV",
                  v: formatCurrency(Math.round(arvOverride * 0.75)),
                },
                {
                  k: "Capital recovered",
                  v: formatCurrency(
                    Math.min(
                      capitalInvested,
                      Math.round(arvOverride * 0.75),
                    ),
                  ),
                },
                {
                  k: "% capital recovered",
                  v: `${Math.min(100, Math.round((Math.round(arvOverride * 0.75) / Math.max(1, capitalInvested)) * 100))}%`,
                },
                {
                  k: "Equity left in deal",
                  v: formatCurrency(Math.max(0, arvOverride - Math.round(arvOverride * 0.75))),
                },
              ]}
              note="Best of both — recycle most capital while keeping the asset for long-term equity."
              highlight={false}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── 7. Verdict Card ─────────────────────────────────────────── */}
      <Card
        className={`border-2 ${scoreBorderClass(score)}`}
      >
        <CardContent className="py-6">
          <div className="flex items-start gap-4">
            <div className="shrink-0">
              {scoreTone(score) === "good" ? (
                <CheckCircle2 className={`size-10 ${scoreColourClass(score)}`} />
              ) : (
                <AlertTriangle className={`size-10 ${scoreColourClass(score)}`} />
              )}
            </div>
            <div className="flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <h3 className="text-xl font-semibold">
                  {scoreLabel} Flip Deal
                </h3>
                <Badge variant="outline" className={verdictColor}>
                  {score}/100
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {verdictCopy(score, postTax, postTaxROI, passesStrict, passesSimple, projectMonths)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── 7b. Stress table (P3-14) ───────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle>Flip Stress Test</CardTitle>
          <CardDescription>
            Each row re-runs the full flip with one change — fees, finance, holding costs and tax all follow. Break-even sale price {formatCurrency(results.flipBreakEvenPrice ?? 0)}.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Scenario</th>
                <th className="py-2 pr-3 font-medium">Input</th>
                <th className="py-2 pr-3 text-right font-medium">Pre-tax profit</th>
                <th className="py-2 pr-3 text-right font-medium">Change</th>
                <th className="py-2 pr-3 text-right font-medium">Post-tax profit</th>
                <th className="py-2 pr-3 text-right font-medium">Post-tax ROI</th>
                <th className="py-2 text-right font-medium">Annualised</th>
              </tr>
            </thead>
            <tbody>
              {stressRows.map((row) => (
                <tr key={row.key} className={`border-b border-border/40 ${row.key === "base" ? "font-semibold" : ""}`}>
                  <td className="py-2 pr-3">{row.label}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{row.input}</td>
                  <td className={`py-2 pr-3 text-right ${row.preTaxProfit < 0 ? "text-red-600 dark:text-red-400" : ""}`}>
                    {formatCurrency(row.preTaxProfit)}
                  </td>
                  <td className="py-2 pr-3 text-right text-muted-foreground">
                    {row.key === "base" ? "—" : `${row.deltaPreTax >= 0 ? "+" : "−"}${formatCurrency(Math.abs(row.deltaPreTax))}`}
                  </td>
                  <td className="py-2 pr-3 text-right">{formatCurrency(row.postTaxProfit)}</td>
                  <td className="py-2 pr-3 text-right">{row.postTaxRoiPct.toFixed(1)}%</td>
                  <td className="py-2 text-right">{row.annualisedRoiPct === null ? "—" : `${row.annualisedRoiPct.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* ── 8. Sensitivity Sliders ──────────────────────────────────── */}
      <Card className="no-print">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" />
            Sensitivity Analysis
          </CardTitle>
          <CardDescription>
            Drag to test different ARV, refurb, and timeline assumptions —
            every card above recomputes live.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <SliderRow
            label="ARV"
            value={arvOverride}
            min={Math.max(0, Math.round(arv * 0.8))}
            max={Math.round(arv * 1.2)}
            step={1000}
            format={(v) => formatCurrency(v)}
            onChange={setArvOverride}
            delta={arvOverride - arv}
            deltaLabel={arvOverride !== arv ? `${((arvOverride / arv - 1) * 100).toFixed(1)}% vs entered` : "at entered ARV"}
          />
          <SliderRow
            label="Refurb budget"
            value={refurbOverride}
            min={Math.max(0, Math.round((data.refurbishmentBudget || 0) * 0.6))}
            max={Math.round((data.refurbishmentBudget || 0) * 1.5)}
            step={500}
            format={(v) => formatCurrency(v)}
            onChange={setRefurbOverride}
            delta={refurbOverride - (data.refurbishmentBudget || 0)}
            deltaLabel={
              refurbOverride !== (data.refurbishmentBudget || 0)
                ? `${(((refurbOverride / (data.refurbishmentBudget || 1)) - 1) * 100).toFixed(1)}% vs entered`
                : "at entered refurb"
            }
            icon={<Hammer className="size-4 text-muted-foreground" />}
          />
          <SliderRow
            label="Holding months"
            value={holdingOverride}
            min={Math.max(1, (data.flipHoldingMonths ?? 6) - 6)}
            max={Math.min(36, (data.flipHoldingMonths ?? 6) + 12)}
            step={1}
            format={(v) => `${v} mo`}
            onChange={setHoldingOverride}
            delta={holdingOverride - (data.flipHoldingMonths ?? 6)}
            deltaLabel={
              holdingOverride !== (data.flipHoldingMonths ?? 6)
                ? `${holdingOverride - (data.flipHoldingMonths ?? 6) > 0 ? "+" : ""}${holdingOverride - (data.flipHoldingMonths ?? 6)} mo vs entered`
                : "at entered duration"
            }
            icon={<Calendar className="size-4 text-muted-foreground" />}
          />

          {sensitivityDirty && (
            <div className="flex items-center justify-between border-y border-foreground py-3 text-sm">
              <span className="text-muted-foreground">
                Live recalc — sliders feeding every card above
              </span>
              <button
                type="button"
                onClick={() => {
                  setArvOverride(arv)
                  setRefurbOverride(data.refurbishmentBudget || 0)
                  setHoldingOverride(data.flipHoldingMonths ?? 6)
                }}
                className="text-xs font-medium text-primary underline hover:text-primary/80"
              >
                Reset to entered values
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Print-only: Assumptions & Methodology ──────────────────── */}
      <div className="hidden print:block">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assumptions &amp; Methodology</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs leading-relaxed">
            <div>
              <strong>Stamp Duty Land Tax (SDLT)</strong> — calculated under
              2024/25 rules for{" "}
              {data.buyerType === "additional"
                ? "additional / second-home property (5% surcharge across all bands)"
                : "first-time buyer (relief up to £500k)"}
              . Figures shown are the statutory amount due at completion,
              not an estimate.
            </div>
            <div>
              <strong>Refurbishment</strong> — base budget of{" "}
              {formatCurrency(refurbBudget)} plus{" "}
              {data.refurbContingencyPercent ?? 10}% contingency (
              {formatCurrency(refurbContingency)}). Line-item breakdown
              available in the Refurb Cost Builder on the input form.
            </div>
            <div>
              <strong>Holding costs</strong> — {formatCurrency(monthlyHolding)}
              /month (council tax + unoccupied insurance + utilities
              {(data.flipServiceChargeMonthly ?? 0) > 0 ? " + service charge" : ""}
              ) across {r.flipHoldingMonths ?? 0} months held.
            </div>
            <div>
              <strong>Finance</strong> —{" "}
              {data.purchaseType === "bridging-loan" ? (
                <>
                  Bridging loan: {data.bridgingLTV ?? 70}% LTV @{" "}
                  {(data.bridgingMonthlyRate ?? 0.75).toFixed(2)}% per month
                  over {r.flipHoldingMonths ?? 0} months,
                  {(data.bridgingArrangementFee ?? 1).toFixed(1)}% arrangement
                  + {(data.bridgingExitFee ?? 0.5).toFixed(1)}% exit fee.
                </>
              ) : data.purchaseType === "mortgage" ? (
                <>
                  Buy-to-let style mortgage at{" "}
                  {data.interestRate.toFixed(2)}% ({data.mortgageType}) over
                  the {r.flipHoldingMonths ?? 0}-month hold — assumes
                  interest-only economics during the flip even if a
                  repayment mortgage is held post-sale.
                </>
              ) : (
                "Cash purchase — no finance costs."
              )}
            </div>
            <div>
              <strong>Exit</strong> — estate agent{" "}
              {(data.flipAgentFeePercent ?? 1.5).toFixed(1)}% of ARV ={" "}
              {formatCurrency(agentFee)}, plus{" "}
              {formatCurrency(saleLegal)} sale legal +{" "}
              {formatCurrency(marketing)} marketing. Assumes typical UK
              no-VAT agent quote — confirm inclusive of VAT with
              individual agents.
            </div>
            <div>
              <strong>Tax</strong> —{" "}
              {taxType === "ct" ? (
                <>
                  Limited-company basis. Corporation Tax at{" "}
                  {r.flipTaxRateUsed}% on the full pre-tax profit (finance
                  interest and holding costs are CT-deductible). Does not
                  model marginal relief bands precisely between £50k and
                  £250k.
                </>
              ) : taxType === "income" ? (
                <>
                  Individual, <strong>trading</strong> basis ({UK_PERSONAL_TAX.taxYear} rates,
                  England, Wales &amp; NI). Profit taxed as income: Income Tax at{" "}
                  {UK_PERSONAL_TAX.incomeTax[data.flipTaxBand ?? "higher"]}% plus Class 4 NIC at{" "}
                  {(data.flipTaxBand ?? "higher") === "basic" ? UK_PERSONAL_TAX.class4Nic.main : UK_PERSONAL_TAX.class4Nic.upper}%
                  , on the whole pre-tax profit (all costs deductible). Ignores the
                  Personal Allowance and band straddling, and Scottish Income Tax
                  rates differ. HMRC usually treats repeated buy–refurb–sell as a
                  trade (
                  <a href={BADGES_OF_TRADE_URL} target="_blank" rel="noopener noreferrer" className="underline">
                    badges of trade, BIM20205
                  </a>
                  ). An estimate, not tax advice.
                </>
              ) : (
                <>
                  Individual, <strong>investment</strong> basis (CGT,{" "}
                  {UK_PERSONAL_TAX.taxYear} rates). Residential property gains taxed at {r.flipTaxRateUsed}%
                  {data.flipTaxBand === "basic" ? " (basic rate)" : " (higher / additional rate)"}
                  . Annual exempt amount of £{UK_PERSONAL_TAX.cgtAnnualExemptAmount.toLocaleString("en-GB")} applied, reduced by any
                  other gains declared this tax year (
                  {formatCurrency(data.flipOtherGainsThisYear ?? 0)}).
                  Holding costs and finance interest are not CGT-deductible.
                  Only right for a one-off investment sale: HMRC usually treats
                  repeated flips as a trade (
                  <a href={BADGES_OF_TRADE_URL} target="_blank" rel="noopener noreferrer" className="underline">
                    BIM20205
                  </a>
                  ). An estimate, not tax advice.
                </>
              )}
            </div>
            <div>
              <strong>70% rule</strong> — <em>Simple</em>: max purchase =
              ARV × 0.70 − refurb total. <em>Strict</em>: max purchase = ARV
              × 0.70 − every non-purchase cost (SDLT, legal, survey,
              refurb, holding, finance, exit). Passing strict means a 30%
              margin survives all realistic costs.
            </div>
            <div>
              <strong>Deal score</strong> — 5-axis weighted: profit margin
              vs ARV (25), post-tax ROI (25), 70% rule (20, strict = full /
              simple = half), refurb uplift multiplier (15), timeline risk
              (15).
            </div>
          </CardContent>
        </Card>

        {/* ── ARV Estimator — Refurbished Comparables ──────────────────── */}
        <div className="mt-4">
          <GdvComparables
            heading="ARV Estimator — Refurbished Comparables"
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

        <Card className="mt-4">
          <CardContent className="py-4 text-[10px] leading-relaxed text-muted-foreground">
            <strong>Disclaimer:</strong> This report is for investor
            decision support and is not tax, legal, or investment advice.
            Numbers depend on user inputs and UK tax rules as of the issue
            date shown on the cover. Confirm SDLT, CGT/CT liability, and
            financing quotes with a qualified professional before
            committing capital. ARV estimates derived from Land Registry
            sold comparables + EPC floor areas are directional — always
            verify with a RICS valuation for formal lender purposes.
          </CardContent>
        </Card>
      </div>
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
  const toneClass =
    tone === "good"
      ? "text-green-600 dark:text-green-400"
      : tone === "bad"
        ? "text-red-600 dark:text-red-400"
        : tone === "ok"
          ? "text-amber-600 dark:text-amber-400"
          : "text-foreground"
  return (
    <div className="min-w-0 border-t border-border pt-3">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className={`mt-1 text-xl font-semibold ${toneClass}`}>{value}</div>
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
        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${
          positive
            ? "bg-primary text-primary-foreground"
            : "bg-quiet text-foreground"
        }`}
      >
        {icon}
      </div>
      <div className="flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">{phase}</span>
          <span
            className={`text-sm font-semibold ${positive ? "text-green-600" : ""}`}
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

function SectionRow({
  title,
  highlight = false,
}: {
  title: string
  highlight?: boolean
}) {
  return (
    <tr className={highlight ? "border-b border-foreground" : "border-b border-border"}>
      <td
        colSpan={2}
        className="pb-2 pt-5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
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
}: {
  label: string
  value: number
  bold?: boolean
  sub?: string
}) {
  return (
    <tr className="border-t border-border">
      <td className="py-3 pr-3">
        <div className={bold ? "font-medium" : ""}>{label}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </td>
      <td
        className={`py-3 text-right tabular-nums ${bold ? "font-semibold" : ""}`}
      >
        {formatCurrency(value)}
      </td>
    </tr>
  )
}

function ComparisonTile({
  title,
  lines,
  note,
  highlight,
}: {
  title: string
  lines: { k: string; v: string; bold?: boolean }[]
  note: string
  highlight: boolean
}) {
  return (
    <div
      className={`rounded-[20px] border p-5 ${highlight ? "border-foreground" : "border-border"}`}
    >
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="space-y-1 text-sm">
        {lines.map((l) => (
          <div key={l.k} className="flex items-baseline justify-between">
            <span className="text-muted-foreground">{l.k}</span>
            <span className={l.bold ? "font-semibold" : ""}>{l.v}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  delta,
  deltaLabel,
  icon,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
  delta: number
  deltaLabel: string
  icon?: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-sm font-medium">{label}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold tabular-nums">
            {format(value)}
          </span>
          <span
            className={`text-xs ${delta > 0 ? "text-green-600" : delta < 0 ? "text-red-600" : "text-muted-foreground"}`}
          >
            {deltaLabel}
          </span>
        </div>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(v[0])}
      />
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  )
}

function verdictCopy(
  total: number,
  postTax: number,
  roi: number,
  passesStrict: boolean,
  passesSimple: boolean,
  months: number,
): string {
  switch (bandFromTotal(total).label) {
    case "Exceptional":
      return `Exceptional flip: ${formatCurrency(postTax)} take-home at ${roi.toFixed(1)}% ROI${passesStrict ? " with the strict 70% rule passing" : ""}. A ${months}-month project of this quality is rare — sanity-check the ARV with fresh comps, then move.`
    case "Good Deal":
      return `Strong numbers: ${formatCurrency(postTax)} post-tax, ${roi.toFixed(1)}% ROI${passesStrict ? " and passes strict 70%" : passesSimple ? " and passes simple 70%" : ""}. Firm refurb quotes + a realistic sale timeline are the next due-diligence steps.`
    case "Fair Deal":
      return `Workable but thin. ${formatCurrency(postTax)} take-home on a ${months}-month project${!passesStrict && passesSimple ? " that only clears the simple 70% rule" : ""}. Every £5k of refurb creep or one extra month of finance eats the margin — push for price cuts before committing.`
    case "Marginal":
    case "Weak Deal":
      return `Marginal. Either ARV is optimistic, refurb is light, or the 70% rule fails. Re-verify comps, get multiple refurb quotes, and model a worst-case timeline before this becomes a loss.`
  }
  return `Fails the fundamentals — low margin, weak ROI, ${!passesSimple ? "breaks the 70% rule, " : ""}and the take-home doesn't justify the risk. Walk, renegotiate hard, or pivot to BRRRR / BTL.`
}
