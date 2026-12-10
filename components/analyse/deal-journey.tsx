"use client"

/**
 * Deal journey band: the deal told phase by phase on a dark band.
 *
 * Every figure is read from the engine's results (or echoed form inputs).
 * Nothing is recalculated here: the band only picks fields and labels
 * them per strategy.
 */

import type { CalculationResults, PropertyFormData } from "@/lib/types"
import { formatCurrency, formatPercent } from "@/lib/calculations"
import { acquisitionBreakdown, financeRows, type MoneyRow } from "@/lib/resultSummary"

interface Phase {
  title: string
  value: string
  detail?: string
}

interface Summary {
  label: string
  value: string
}

const gbp = (n: number | undefined) => formatCurrency(Math.round(n ?? 0))

function signed(n: number): string {
  const r = Math.round(n)
  return r < 0 ? `−${formatCurrency(Math.abs(r))}` : formatCurrency(r)
}

function buyDetail(data: PropertyFormData, results: CalculationResults, withRefurb = false) {
  const tax = results.sdltTaxName ?? "SDLT"
  const extra = withRefurb && data.refurbishmentBudget > 0 ? ", fees and refurb" : " and fees"
  return `${gbp(data.purchasePrice)} price plus ${tax}${extra}`
}

function journeyFor(
  data: PropertyFormData,
  results: CalculationResults,
): { phases: Phase[]; summary: Summary[] } | null {
  const cashFlowNote = `${signed(results.monthlyCashFlow)} a month after all costs`

  switch (data.investmentType) {
    case "brr": {
      if (results.brrrrAcquisitionCost === undefined) return null
      const refi = results.refinancedMortgageAmount ?? 0
      const refiDetail =
        results.brrrrRefinanceLimitedBy === "icr"
          ? "Capped by the lender's rent cover test"
          : data.refinanceLTV && data.arv
          ? `${data.refinanceLTV}% of the ${gbp(data.arv)} end value`
          : "New mortgage on the end value"
      const hasExtras =
        (results.brrrrRefurbContingency ?? 0) > 0 || (results.brrrrRefurbHoldingCost ?? 0) > 0
      return {
        phases: [
          { title: "Buy", value: gbp(results.brrrrAcquisitionCost), detail: buyDetail(data, results) },
          {
            title: "Refurbish",
            value: gbp(results.brrrrRefurbTotal),
            detail: hasExtras ? "Refurb budget with contingency and holding costs" : "Refurb budget",
          },
          { title: "Refinance", value: gbp(refi), detail: refiDetail },
          { title: "Rent", value: `${gbp(results.monthlyIncome)} pcm`, detail: cashFlowNote },
        ],
        summary: [
          { label: "Cash in", value: gbp(results.brrrrTotalCashInvested) },
          { label: "Back out on refinance", value: gbp(results.brrrrCapitalReturned) },
          { label: "Cash left in", value: gbp(results.moneyLeftInDeal) },
        ],
      }
    }

    case "flip": {
      if (results.flipAcquisitionCost === undefined) return null
      const months = results.flipHoldingMonths ?? data.flipHoldingMonths
      return {
        phases: [
          { title: "Buy", value: gbp(results.flipAcquisitionCost), detail: buyDetail(data, results) },
          {
            title: "Refurbish",
            value: gbp(results.flipRefurbTotal),
            detail: (results.flipRefurbContingency ?? 0) > 0 ? "Refurb budget with contingency" : "Refurb budget",
          },
          {
            title: "Hold",
            value: gbp(results.flipHoldingCostsTotal),
            detail: `${months ? `${months} months of holding costs. ` : ""}Finance ${gbp(results.flipFinanceTotal)}`,
          },
          {
            title: "Sell",
            value: gbp(data.arv),
            detail: `${gbp(results.flipExitCostsTotal)} selling costs`,
          },
        ],
        summary: [
          { label: "Cash in", value: gbp(results.flipTotalCapitalInvested) },
          { label: "Profit before tax", value: signed(results.flipNetProfit ?? 0) },
          ...(results.flipPostTaxProfit !== undefined
            ? [{ label: "Profit after tax", value: signed(results.flipPostTaxProfit) }]
            : []),
          ...(results.flipROI !== undefined ? [{ label: "Return on cash", value: formatPercent(results.flipROI) }] : []),
        ],
      }
    }

    case "development": {
      const dev = results.development
      if (!dev) return null
      return {
        phases: [
          { title: "Buy the site", value: gbp(dev.acquisitionTotal), detail: buyDetail(data, results) },
          {
            title: "Build",
            value: gbp(dev.constructionTotal),
            detail: `${dev.totalUnits} unit${dev.totalUnits === 1 ? "" : "s"}, ${Math.round(dev.totalGIA).toLocaleString("en-GB")} m²`,
          },
          {
            title: "Finance",
            value: gbp(dev.financeCostTotal),
            detail: `${dev.financeTermMonths} months at ${dev.financeRateUsed}%`,
          },
          { title: "Sell", value: gbp(dev.totalGDV), detail: `${gbp(dev.exitCostsTotal)} sales costs` },
        ],
        summary: [
          { label: "Total cost", value: gbp(dev.totalDevelopmentCost) },
          { label: "Profit", value: signed(dev.grossProfit) },
          { label: "Profit on cost", value: formatPercent(dev.profitOnCost) },
        ],
      }
    }

    case "r2sa": {
      const owned = data.saOwnershipType === "own"
      const occ = data.saOccupancyRate
      return {
        phases: [
          {
            title: "Set up",
            value: gbp(results.totalCapitalRequired),
            detail: owned ? "Deposit, tax, fees and setup" : "Deposit, advance rent and setup",
          },
          {
            title: "Let by the night",
            value: `${gbp(results.monthlyIncome)} pcm`,
            detail: occ ? `At ${occ}% occupancy` : "Monthly revenue",
          },
          {
            title: "Run",
            value: `${gbp(results.monthlyExpenses)} pcm`,
            detail: owned ? "Platform, cleaning, bills and mortgage" : "Platform, cleaning, bills and lease",
          },
          {
            title: "Profit",
            value: `${signed(results.monthlyCashFlow)} pcm`,
            detail: `${signed(results.annualCashFlow)} a year`,
          },
        ],
        summary: [
          { label: "Cash in", value: gbp(results.totalCapitalRequired) },
          { label: "Profit a year", value: signed(results.annualCashFlow) },
          { label: "Return on cash", value: formatPercent(results.cashOnCashReturn) },
        ],
      }
    }

    default: {
      // BTL and HMO
      const isCash = data.purchaseType === "cash" || results.mortgageAmount <= 0
      const isBridge = data.purchaseType === "bridging-loan"
      const y5 = results.fiveYearProjection[results.fiveYearProjection.length - 1]
      const rooms = data.investmentType === "hmo" ? results.hmoTotalRooms ?? data.roomCount : undefined
      const phases: Phase[] = [
        { title: "Buy", value: gbp(results.totalPurchaseCost), detail: buyDetail(data, results, true) },
        isCash
          ? { title: "Finance", value: "Cash", detail: "No mortgage" }
          : {
              title: "Finance",
              value: gbp(results.mortgageAmount),
              detail: isBridge
                ? "Bridging loan"
                : `${100 - data.depositPercentage}% loan, ${gbp(results.monthlyMortgagePayment)} a month`,
            },
        {
          title: "Rent",
          value: `${gbp(results.monthlyIncome)} pcm`,
          detail: [
            rooms ? `${rooms} rooms` : null,
            data.voidWeeks > 0 ? "after voids" : null,
          ]
            .filter(Boolean)
            .join(", ")
            .replace(/^./, (c) => c.toUpperCase())
            .concat(rooms || data.voidWeeks > 0 ? ". " : "", cashFlowNote),
        },
      ]
      if (y5) {
        phases.push({
          title: `Hold ${y5.year} years`,
          value: gbp(y5.equity),
          detail: `Equity at ${data.capitalGrowthRate ?? 4}% growth a year`,
        })
      }
      return {
        phases,
        summary: [
          { label: "Cash in", value: gbp(results.totalCapitalRequired) },
          { label: "Cash flow a year", value: signed(results.annualCashFlow) },
          { label: "Return on cash", value: formatPercent(results.cashOnCashReturn) },
        ],
      }
    }
  }
}

function MoneyList({
  title,
  rows,
  total,
}: {
  title: string
  rows: MoneyRow[]
  total?: { label: string; value: number }
}) {
  return (
    <div className="min-w-0">
      <h3 className="font-heading text-lg font-bold tracking-[-0.02em]">{title}</h3>
      <dl className="mt-3">
        {rows.map((r) => (
          <div
            key={r.label}
            className="num flex items-baseline justify-between gap-4 border-b border-white/10 py-2.5 text-[14.5px]"
          >
            <dt className="min-w-0 text-band-muted">
              {r.label}
              {r.note && <span className="block text-[12.5px] text-band-muted/80">{r.note}</span>}
            </dt>
            <dd className="shrink-0 font-semibold">{r.value === null ? "Not provided" : gbp(r.value)}</dd>
          </div>
        ))}
        {total && (
          <div className="num flex items-baseline justify-between gap-4 pt-3 text-[15px]">
            <dt className="font-bold">{total.label}</dt>
            <dd className="font-heading text-lg font-extrabold">{gbp(total.value)}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}

export function DealJourneyBand({
  data,
  results,
}: {
  data: PropertyFormData
  results: CalculationResults
}) {
  const journey = journeyFor(data, results)
  if (!journey || journey.phases.length === 0) return null
  const { phases, summary } = journey
  // BTL and HMO: itemise every pound so the costs add up to Total Acquisition.
  const itemised = data.investmentType === "btl" || data.investmentType === "hmo"
  const buying = itemised ? acquisitionBreakdown(data, results) : null
  // The travelling dot is timed for four phases.
  const animated = phases.length === 4

  return (
    <section
      aria-labelledby="journey-h"
      className="mz-motion rounded-[20px] bg-band px-[clamp(22px,4.5vw,48px)] pb-[60px] pt-14 text-band-foreground print:hidden"
    >
      <div className="max-w-[640px]">
        <h2
          id="journey-h"
          className="font-heading text-[clamp(28px,3.6vw,38px)] font-extrabold leading-[1.05] tracking-[-0.03em]"
        >
          Deal journey
        </h2>
        <p className="mt-2.5 text-[15.5px] leading-relaxed text-band-muted">
          Every pound in and out of the deal, phase by phase.
        </p>
      </div>

      <div
        role="list"
        className="relative mt-10 grid grid-cols-1 gap-8 min-[481px]:grid-cols-2 min-[821px]:grid-cols-4 min-[821px]:pt-[30px]"
      >
        <span
          aria-hidden="true"
          className="absolute left-[5px] right-0 top-[5px] hidden h-px bg-white/[0.18] min-[821px]:block"
        />
        {animated && (
          <span
            aria-hidden="true"
            className="mz-journey-dot absolute left-0 top-0 hidden size-[11px] rounded-full bg-white shadow-[0_0_0_5px_rgba(255,255,255,0.12)] min-[821px]:block"
          />
        )}
        {phases.map((p, i) => (
          <div
            key={p.title}
            role="listitem"
            className="relative min-w-0 before:absolute before:-top-[30px] before:left-0 before:hidden before:size-[11px] before:rounded-full before:border-[1.5px] before:border-white/35 before:bg-band before:content-[''] min-[821px]:before:block"
          >
            <span
              className={`block font-heading text-[13px] font-bold text-band-foreground ${animated ? "mz-phase-num" : ""}`}
              style={animated ? ({ animationDelay: `${i * 1.5}s` } as React.CSSProperties) : undefined}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="mt-2 font-heading text-xl font-bold tracking-[-0.02em]">{p.title}</h3>
            <b className="num mt-2.5 block font-heading text-[26px] font-extrabold tracking-[-0.03em]">
              {p.value}
            </b>
            {p.detail && (
              <span className="mt-1 block text-[13.5px] leading-normal text-band-muted">{p.detail}</span>
            )}
          </div>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap gap-x-12 gap-y-4 border-t border-white/10 pt-6">
        {summary.map((s) => (
          <div key={s.label} className="flex flex-col gap-0.5">
            <span className="text-[13px] text-band-muted">{s.label}</span>
            <b className="num font-heading text-[22px] font-extrabold tracking-[-0.02em]">{s.value}</b>
          </div>
        ))}
      </div>

      {buying && (
        <div className="mt-10 grid grid-cols-1 gap-10 border-t border-white/10 pt-8 min-[821px]:grid-cols-2">
          <MoneyList
            title="Money in: buying"
            rows={buying.rows}
            total={{ label: "Total acquisition", value: buying.total }}
          />
          <MoneyList title="Money in: finance" rows={financeRows(data, results)} />
        </div>
      )}
    </section>
  )
}
