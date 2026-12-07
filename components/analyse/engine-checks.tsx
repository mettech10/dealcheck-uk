"use client"

/**
 * Display-only view of a Flask engine response.
 * No deal maths — the numbers are already on the payload.
 */

import type { EngineAnalysis, EngineFlag, TrafficLight } from "@/lib/engine/types"

function gbp(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—"
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function pct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—"
  return `${value.toFixed(digits)}%`
}

function lightClass(light: TrafficLight): string {
  if (light === "green") return "bg-emerald-500"
  if (light === "amber") return "bg-amber-500"
  return "bg-red-500"
}

function passClass(pass: boolean): string {
  return pass
    ? "text-emerald-700 dark:text-emerald-400"
    : "text-red-700 dark:text-red-400"
}

function FlagList({ flags }: { flags: EngineFlag[] }) {
  if (flags.length === 0) return null
  return (
    <ul className="flex flex-col gap-1.5">
      {flags.map((flag) => (
        <li key={`${flag.code}-${flag.message}`} className="text-sm text-foreground">
          <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
            {flag.severity.replaceAll("_", " ")}
          </span>
          {flag.message}
        </li>
      ))}
    </ul>
  )
}

export function EngineChecksPanel({ analysis }: { analysis: EngineAnalysis }) {
  if (analysis.source !== "flask") return null
  const checks = analysis.checks
  const assumptions = analysis.assumptions ?? []
  const flags = analysis.flags ?? []

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-4" data-engine-checks>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Engine checks</h3>
        <p className="text-xs text-muted-foreground">Methodology {analysis.methodologyVersion}</p>
      </div>

      {assumptions.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Assumptions used
          </h4>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {assumptions.map((row) => (
              <li key={row.key} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{row.label}</span>
                <span className="font-medium text-foreground">
                  {typeof row.value === "number" ? row.value.toLocaleString("en-GB") : row.value}
                  <span className="ml-1 text-[10px] uppercase text-muted-foreground">{row.source}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {checks && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-border/60 p-3">
            <p className="text-xs text-muted-foreground">Cash ROI on money in</p>
            <p className={`mt-1 text-lg font-semibold ${passClass(checks.cashRoi.pass)}`}>
              {pct(checks.cashRoi.value)}
            </p>
            <p className="text-xs text-muted-foreground">
              Target {pct(checks.cashRoi.target, 0)}. {checks.cashRoi.pass ? "Meets target." : "Does not meet target."}
            </p>
          </div>

          {checks.bmv && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">Below-market value</p>
              <p className={`mt-1 text-lg font-semibold ${passClass(checks.bmv.pass)}`}>
                {pct(checks.bmv.bmvPct)}
              </p>
              <p className="text-xs text-muted-foreground">
                Price to comps {pct(checks.bmv.priceToCompsPct, 0)} · {checks.bmv.band.replaceAll("_", " ")} · market{" "}
                {gbp(checks.bmv.marketValue)}
              </p>
            </div>
          )}

          {checks.refinance75 && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">75% refinance</p>
              <p className={`mt-1 text-lg font-semibold ${passClass(checks.refinance75.pass)}`}>
                {checks.refinance75.roiInfinite
                  ? "Infinite"
                  : pct(checks.refinance75.roiOnMoneyLeftIn)}
              </p>
              <p className="text-xs text-muted-foreground">
                Cash released {gbp(checks.refinance75.cashReleased)} · money left in{" "}
                {gbp(checks.refinance75.moneyLeftIn)}
              </p>
            </div>
          )}

          {checks.hmoTrafficLights && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">HMO traffic lights</p>
              <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                <li className="flex items-center justify-between gap-2">
                  <span>NOI margin {pct(checks.hmoTrafficLights.noiMarginPct, 1)}</span>
                  <span className={`size-2.5 rounded-full ${lightClass(checks.hmoTrafficLights.noiMargin)}`} />
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Net yield {pct(checks.hmoTrafficLights.netYieldPct)}</span>
                  <span className={`size-2.5 rounded-full ${lightClass(checks.hmoTrafficLights.netYield)}`} />
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Cash on cash {pct(checks.hmoTrafficLights.cashOnCashPct)}</span>
                  <span className={`size-2.5 rounded-full ${lightClass(checks.hmoTrafficLights.cashOnCash)}`} />
                </li>
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">NOI {gbp(checks.hmoTrafficLights.noi)} / month</p>
            </div>
          )}

          {checks.affordability && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">Affordability</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{gbp(checks.affordability.maxLoan)}</p>
              <p className="text-xs text-muted-foreground">
                Binding constraint {checks.affordability.binding.toUpperCase()} · ICR {checks.affordability.icr}% · stress{" "}
                {pct(checks.affordability.stressRatePct, 1)}
              </p>
            </div>
          )}

          {checks.rentToRent && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">Rent to rent</p>
              <p className={`mt-1 text-lg font-semibold ${passClass(checks.rentToRent.pass)}`}>
                {gbp(checks.rentToRent.monthlyProfit)} / month
              </p>
              <p className="text-xs text-muted-foreground">
                Margin {pct(checks.rentToRent.marginPct)} · payback{" "}
                {checks.rentToRent.paybackMonths == null ? "—" : `${checks.rentToRent.paybackMonths} months`}
              </p>
            </div>
          )}

          {checks.saBreakEven && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">Short-stay break-even</p>
              <p className={`mt-1 text-lg font-semibold ${passClass(checks.saBreakEven.pass)}`}>
                {checks.saBreakEven.pass ? "Covers costs at 50%" : "Does not cover costs at 50%"}
              </p>
              <p className="text-xs text-muted-foreground">
                Profit at 50% occupancy {gbp(checks.saBreakEven.profitAt50)}
              </p>
            </div>
          )}

          <div className="rounded-lg border border-border/60 p-3">
            <p className="text-xs text-muted-foreground">SDLT</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{gbp(checks.sdlt.amount)}</p>
            <p className="text-xs text-muted-foreground">
              {checks.sdlt.regime.replaceAll("_", " ")} · {checks.sdlt.method}
              {checks.sdlt.needsAdviserCheck ? " · Needs adviser check" : ""}
            </p>
            {checks.sdlt.reason && <p className="mt-1 text-xs text-muted-foreground">{checks.sdlt.reason}</p>}
          </div>

          {checks.flipStack && checks.flipStack.length > 0 && (
            <div className="rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">Flip stack</p>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {checks.flipStack.map((row) => (
                  <li key={row.pctOfEndValue} className="flex justify-between">
                    <span>{row.pctOfEndValue}% of end value</span>
                    <span className="font-medium">{gbp(row.profit)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <FlagList flags={flags} />
    </section>
  )
}
