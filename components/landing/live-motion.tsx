"use client"

/**
 * "Watch a deal come alive": a full-width dark band that replays the
 * sample deal from the hero. The score ring sweeps in, the bars grow to
 * their values and each check lands in the feed. Figures are computed from
 * lib/landing-sample.ts; everything holds still under reduced motion.
 */
import Link from "next/link"
import { Check } from "lucide-react"
import { SectionHead } from "@/components/landing/features"
import { useInView } from "@/components/mz/reveal"
import { ScoreRing } from "@/components/mz/score"
import { formatCurrency } from "@/lib/calculations"
import { sampleDeal } from "@/lib/landing-sample"

const { inputs, results, score } = sampleDeal()
const gbp = (n: number) => formatCurrency(Math.round(n))
const clamp = (n: number) => Math.max(4, Math.min(100, n))

const BARS = [
  // Yield and ROI are drawn against a 12% scale; cash flow as the share of rent kept.
  {
    label: "Gross yield",
    value: `${results.grossYield.toFixed(1)}%`,
    width: clamp((results.grossYield / 12) * 100),
    good: results.grossYield > 0,
  },
  {
    label: "Monthly cash flow",
    value: gbp(results.monthlyCashFlow),
    width: clamp((results.monthlyCashFlow / Math.max(1, inputs.monthlyRent)) * 100),
    good: results.monthlyCashFlow >= 0,
  },
  {
    label: "ROI on cash left in",
    value: `${results.cashOnCashReturn.toFixed(1)}%`,
    width: clamp((results.cashOnCashReturn / 12) * 100),
    good: results.cashOnCashReturn >= 0,
  },
]

const FEED = [
  { label: "SDLT calculated", value: gbp(results.sdltAmount) },
  { label: "Rent checked (pcm)", value: gbp(inputs.monthlyRent) },
  { label: "End value (GDV)", value: gbp(inputs.arv ?? 0) },
]

export function LiveMotion() {
  const [ref, seen] = useInView<HTMLDivElement>(0.25)

  return (
    <section id="motion" className="scroll-mt-20 pt-[88px]" aria-labelledby="motion-h">
      <div className="wrap">
        <SectionHead
          id="motion-h"
          title={
            <>
              Watch a Deal
              <br />
              Come Alive
            </>
          }
          body="The analysis animates as it runs. The score ring sweeps in, the bars grow to their values, and each check lands in the feed."
        />
      </div>
      <div className="bg-band pb-16 pt-14 text-band-foreground">
        <div
          ref={ref}
          className="wrap grid grid-cols-1 items-center justify-items-start gap-7 min-[901px]:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] min-[901px]:gap-10"
        >
          <ScoreRing score={score.total} size={148} stroke={11} caption="Deal score / 100" tone="band" accent="var(--cta)" />

          <div className="grid w-full gap-[18px]">
            {BARS.map((b, i) => (
              <div key={b.label}>
                <div className="mb-[7px] flex justify-between text-[13.5px] text-band-muted">
                  <span>{b.label}</span>
                  <b className="font-heading num text-band-foreground">{b.value}</b>
                </div>
                <div className="h-[9px] overflow-hidden rounded-full bg-band-track">
                  <i
                    className={`block h-full origin-left rounded-full ${b.good ? "bg-chart-up" : "bg-chart-down"} transition-transform duration-[1300ms] ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none`}
                    style={{
                      width: `${b.width}%`,
                      transform: seen ? "scaleX(1)" : "scaleX(0)",
                      transitionDelay: `${i * 150}ms`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <ul className="w-full">
            <li className="flex justify-between gap-3.5 border-b border-band-line py-3 text-sm">
              <span className="flex items-center gap-[9px]">
                <span className="size-2 flex-none rounded-full bg-cta animate-[mz-pulse_1.8s_ease-in-out_infinite] motion-reduce:animate-none" />
                Analysis running
              </span>
              <b className="font-heading">Live</b>
            </li>
            {FEED.map((f, i) => (
              <li
                key={f.label}
                className="flex justify-between gap-3.5 border-b border-band-line py-3 text-sm transition-[opacity,transform] duration-[600ms] ease-[cubic-bezier(.22,1,.36,1)] last:border-b-0 motion-reduce:transition-none"
                style={{
                  opacity: seen ? 1 : 0,
                  transform: seen ? "none" : "translateX(16px)",
                  transitionDelay: `${(i + 1) * 120}ms`,
                }}
              >
                <span className="flex items-center gap-[9px]">
                  <Check aria-hidden className="size-3.5 flex-none text-cta" strokeWidth={2.5} />
                  {f.label}
                </span>
                <b className="font-heading num whitespace-nowrap">{f.value}</b>
              </li>
            ))}
          </ul>

          <div className="flex w-full flex-wrap items-center justify-between gap-4 pt-2.5 min-[901px]:col-span-3">
            <p className="text-sm text-band-muted">Sample analysis of the deal above. Figures are illustrative.</p>
            <Link
              href="/analyse"
              className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-cta px-[26px] text-[15px] font-bold text-cta-foreground transition-[background-color,transform] duration-200 hover:bg-cta-hover focus-visible:outline-white active:scale-[0.98] motion-reduce:active:scale-100"
            >
              Run a live analysis <span className="mz-arrow" aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
