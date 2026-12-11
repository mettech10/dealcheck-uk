import Link from "next/link"
import { AnalysisSequence } from "@/components/landing/analysis-sequence"
import { TRIAL_DAYS } from "@/lib/trial"
import type { Viewer } from "@/lib/viewer"

/**
 * Hero: left aligned, the headline is the loudest thing on the page.
 * The proof row only states facts about the product (strategies covered,
 * the SDLT rates used, the Pro trial length from lib/trial.ts).
 */
export function Hero({ viewer = "guest" }: { viewer?: Viewer }) {
  const signedIn = viewer !== "guest"
  return (
    <header className="wrap pb-2 pt-12 md:pt-[72px]">
      <p className="text-sm font-semibold text-muted-foreground">
        <span aria-hidden className="relative mr-2 inline-flex size-2 align-[1px]">
          <span className="absolute inset-0 rounded-full bg-live opacity-60 animate-[mz-live-ping_1.8s_cubic-bezier(0,0,0.2,1)_infinite] motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-live" />
        </span>
        <b className="font-bold text-foreground">Live now</b> · AI-powered property analysis
      </p>
      <h1 className="mt-[18px] max-w-[820px] text-[clamp(46px,7.6vw,80px)] font-extrabold leading-[1.02] tracking-[-0.03em] text-foreground">
        Know your numbers
        <span className="block text-accent-ink">before you invest.</span>
      </h1>
      <p className="mt-[22px] max-w-[600px] text-[17.5px] leading-[1.65] text-muted-foreground">
        Analyse any UK property deal in seconds. Get instant SDLT calculations,
        rental yield, cash flow projections, and AI-powered investment insights
        that help you make smarter decisions.
      </p>
      <div className="mt-[30px] flex flex-wrap gap-3">
        <Link
          href={signedIn ? "/analyse" : "#pricing"}
          className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-cta px-[26px] text-[15px] font-bold text-cta-foreground transition-[background-color,transform] duration-200 hover:bg-cta-hover active:scale-[0.98] motion-reduce:active:scale-100 dark:bg-primary dark:text-primary-foreground"
        >
          {signedIn ? "Analyse a deal" : `Start ${TRIAL_DAYS}-day free trial`}{" "}
          <span className="mz-arrow" aria-hidden>→</span>
        </Link>
        <a
          href="#sdlt"
          className="inline-flex min-h-[52px] items-center rounded-full bg-quiet px-[26px] text-[15px] font-semibold text-foreground transition-[background-color,transform] duration-200 hover:bg-quiet-hover active:scale-[0.98] motion-reduce:active:scale-100"
        >
          Try it: calculate your SDLT
        </a>
      </div>
      <div className="mt-7 flex flex-wrap gap-x-7 gap-y-2 text-sm text-muted-foreground">
        <span>
          <b className="font-heading text-foreground">6</b> Strategies
        </span>
        <span>
          <b className="font-heading text-foreground">Apr 2025</b> SDLT rates
        </span>
        {!signedIn && (
          <span>
            <b className="font-heading text-foreground">{TRIAL_DAYS}-day</b> free Pro trial
          </span>
        )}
      </div>

      <div className="mt-12">
        <AnalysisSequence />
      </div>
    </header>
  )
}
