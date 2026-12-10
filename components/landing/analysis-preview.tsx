/**
 * Hero product preview: the result scene of the home page loop.
 *
 * Flat white surface, space does the grouping. Every figure comes from the
 * sample deal in lib/landing-sample.ts, run through the real engine, so
 * the preview always matches what the analyser would show for those inputs.
 */
import { useId } from "react"
import Link from "next/link"
import { formatCurrency } from "@/lib/calculations"
import { sampleDeal, SAMPLE_SHORT } from "@/lib/landing-sample"

const { inputs, results, score } = sampleDeal()

const gbp = (n: number) => formatCurrency(Math.round(n))
const pct = (n: number) => `${n.toFixed(1)}%`

const TILES = [
  { label: "Gross yield", value: pct(results.grossYield), sub: "On asking price" },
  { label: "Cash left in", value: gbp(results.moneyLeftInDeal ?? 0), sub: "After refinance" },
  {
    label: "Monthly cash flow",
    value: gbp(results.monthlyCashFlow),
    sub: `At ${inputs.refinanceLTV ?? 75}% LTV`,
  },
]

const ROWS = [
  { label: "Purchase + costs", value: gbp(results.brrrrAcquisitionCost ?? results.totalPurchaseCost) },
  { label: "End value (GDV)", value: gbp(inputs.arv ?? 0) },
  { label: "Rent (pcm)", value: gbp(inputs.monthlyRent) },
  { label: "ROI on cash left in", value: pct(results.cashOnCashReturn) },
]

/** Annual cash flow over the 5-year projection, as a flat area line. */
function ProjectionLine() {
  const splitId = `mz-proj-${useId().replace(/[^a-zA-Z0-9]/g, "")}`
  const pts = results.fiveYearProjection.map((y) => y.annualCashFlow)
  const w = 520
  const h = 110
  const max = Math.max(...pts, 1) * 1.15
  const min = Math.min(0, ...pts)
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * w
  const y = (v: number) => h - 8 - ((v - min) / (max - min)) * (h - 16)
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
  const first = pts[0] ?? 0
  const last = pts[pts.length - 1] ?? 0
  const zeroAt = Math.min(1, Math.max(0, y(0) / h))
  // All positive: plain green. Crosses £0: green above, red below.
  const paint = Math.min(...pts) >= 0 ? "var(--chart-up)" : `url(#${splitId})`
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Annual cash flow rising from ${gbp(first)} in year 1 to ${gbp(last)} in year ${pts.length}`}
      className="mt-2.5 block h-auto w-full overflow-visible"
    >
      {/* Green above £0, red below: a hard split at the zero line, no blend. */}
      <defs>
        <linearGradient id={splitId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={h}>
          <stop offset={zeroAt} stopColor="var(--chart-up)" />
          <stop offset={zeroAt} stopColor="var(--chart-down)" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} style={{ fill: paint, opacity: 0.08 }} />
      <path d={line} fill="none" style={{ stroke: paint }} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The result body on its own: the final scene of the hero sequence. */
export function AnalysisPreviewBody() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr]">
      <div className="min-w-0 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-bold leading-tight tracking-[-0.02em] text-foreground">{SAMPLE_SHORT}</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">
              BRRRR · Asking {gbp(inputs.purchasePrice)} · SDLT {gbp(results.sdltAmount)} · Refurb{" "}
              {gbp(inputs.refurbishmentBudget)}
            </p>
          </div>
          <span className="whitespace-nowrap pt-1 text-xs font-bold text-foreground">Sample deal</span>
        </div>

        <div className="mt-[18px] flex flex-wrap gap-3">
          {TILES.map((t) => (
            <div key={t.label} className="min-w-[130px] flex-[1_1_130px] rounded-[20px] bg-background p-4">
              <small className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                {t.label}
              </small>
              <strong className="font-heading num mt-1 block text-[22px] font-extrabold text-foreground">{t.value}</strong>
              <em className="text-xs font-medium not-italic text-muted-foreground">{t.sub}</em>
            </div>
          ))}
        </div>

        <div className="mt-3 rounded-[20px] bg-background p-4">
          <div className="flex justify-between gap-3 text-[13px] font-semibold text-foreground">
            <span>Cash flow projection</span>
            <span className="text-muted-foreground">5-year projections</span>
          </div>
          <ProjectionLine />
        </div>
      </div>

      <aside className="min-w-0 bg-surface-2 p-6">
        <h3 className="text-base font-bold text-foreground">Deal score</h3>
        <div className="font-heading num mt-1.5 text-[42px] font-extrabold leading-[1.15] tracking-[-0.04em] text-foreground">
          {score.total}
          <span className="text-lg tracking-normal text-muted-foreground">/100</span>
        </div>
        <div className="mb-1.5 mt-3.5 h-2 overflow-hidden rounded-full bg-muted">
          <i className="mz-bar block h-full rounded-full bg-foreground" style={{ width: `${score.total}%` }} />
        </div>
        <p className="text-[12.5px] text-muted-foreground">{score.label}</p>
        <div className="mt-2">
          {ROWS.map((r, i) => (
            <div
              key={r.label}
              className={`flex justify-between gap-2.5 py-[13px] text-sm ${i < ROWS.length - 1 ? "border-b border-border" : ""}`}
            >
              <span className="text-muted-foreground">{r.label}</span>
              <b className="font-heading num text-foreground">{r.value}</b>
            </div>
          ))}
        </div>
        <Link
          href="/analyse"
          className="mt-[18px] flex min-h-[46px] w-full items-center justify-center rounded-full bg-quiet text-sm font-semibold text-foreground transition-colors hover:bg-quiet-hover"
        >
          Get your report
        </Link>
      </aside>
    </div>
  )
}

/** Browser chrome for the mock: three dots and the address. */
export function PreviewChrome({ url = "metalyzi.co.uk/analyse" }: { url?: string }) {
  return (
    <div className="flex items-center gap-[7px] py-[13px] pl-6 pr-4" aria-hidden>
      <i className="block size-[11px] rounded-full bg-[#D8D8D2] dark:bg-muted-foreground/25" />
      <i className="block size-[11px] rounded-full bg-[#D8D8D2] dark:bg-muted-foreground/25" />
      <i className="block size-[11px] rounded-full bg-[#D8D8D2] dark:bg-muted-foreground/25" />
      <span className="ml-2.5 max-w-[340px] flex-1 rounded-full bg-background px-3.5 py-1.5 text-center text-xs text-muted-foreground">
        {url}
      </span>
    </div>
  )
}

/** Kept for the previous API: the flat design has no glow. */
export function PreviewGlow() {
  return null
}

/** Assumptions behind the sample, written from the inputs themselves. */
export function SampleNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[13.5px] leading-relaxed text-faint ${className}`}>
      Sample analysis, not a real listing. Figures come from the analyser and assume{" "}
      {gbp(inputs.legalFees + inputs.surveyCosts)} legal and survey fees, refinance at{" "}
      {inputs.refinanceLTV ?? 75}% of a {gbp(inputs.arv ?? 0)} end value, {inputs.refinanceRate ?? inputs.interestRate}%
      {" "}interest-only, {inputs.managementFeePercent}% management and {inputs.voidWeeks} void weeks a year.
    </p>
  )
}

/** Static version, shown under reduced motion. */
export function AnalysisPreview() {
  return (
    <div className="w-full text-left">
      <div className="bg-surface">
        <PreviewChrome />
        <AnalysisPreviewBody />
      </div>
    </div>
  )
}
