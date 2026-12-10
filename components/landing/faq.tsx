"use client"

/**
 * FAQ: hairline items, nothing boxed. One open at a time; the "+" turns
 * 45° and the answer opens with grid-template-rows 0fr → 1fr over .3s.
 * Answers are built from lib/tiers.ts so prices and limits never drift.
 */
import { useState } from "react"
import { SectionHead } from "@/components/landing/features"
import { TIERS_BY_ID } from "@/lib/tiers"
import { TRIAL_DAYS } from "@/lib/trial"

const pro = TIERS_BY_ID.pro
const ppa = TIERS_BY_ID.pay_per_analysis

const FAQS: [string, string][] = [
  [
    "Is there a free trial?",
    `Yes. Pro is free for ${TRIAL_DAYS} days, with unlimited analyses and all 6 strategies. We take a card when you start; if you cancel before the trial ends you aren't charged, otherwise it's £${pro.price} a month. Prefer not to subscribe? Pay £${ppa.price} for a single analysis.`,
  ],
  ["Which strategies does Metalyzi cover?", "All 6 strategies: BTL, HMO, BRRRR, Flip, SA and Development."],
  [
    "What does the AI review include?",
    "An AI-generated deal score out of 100, strengths, risks, and a personalised recommendation. The engine first calculates SDLT, mortgage payments, yields, and cash flow, then compares against market benchmarks.",
  ],
  [
    "Can I export a PDF report?",
    `Yes. Pay Per Analysis (£${ppa.price}) includes PDF report export for that analysis, and Pro includes PDF export on every analysis, with unlimited saved deals.`,
  ],
]

export function Faq() {
  const [open, setOpen] = useState(-1)
  return (
    <section id="faq" className="scroll-mt-20 pb-2 pt-[88px]" aria-labelledby="faq-h">
      <div className="wrap">
        <SectionHead id="faq-h" title="Questions, answered." />
        <div className="max-w-[760px] border-t border-border">
          {FAQS.map(([q, a], i) => {
            const on = open === i
            return (
              <div key={q} className="border-b border-border">
                <button
                  type="button"
                  aria-expanded={on}
                  aria-controls={`faq-a-${i}`}
                  onClick={() => setOpen(on ? -1 : i)}
                  className="flex min-h-11 w-full items-center justify-between gap-4 py-5 text-left text-[15.5px] font-semibold text-foreground"
                >
                  {q}
                  <span
                    aria-hidden
                    className="inline-block text-xl leading-none text-muted-foreground transition-transform duration-200 motion-reduce:transition-none"
                    style={{ transform: on ? "rotate(45deg)" : "none" }}
                  >
                    +
                  </span>
                </button>
                <div
                  id={`faq-a-${i}`}
                  className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none"
                  style={{ gridTemplateRows: on ? "1fr" : "0fr" }}
                >
                  <div className="min-h-0 overflow-hidden" style={{ visibility: on ? "visible" : "hidden" }}>
                    <p className="max-w-[620px] pb-5 text-[14.5px] leading-[1.65] text-muted-foreground">{a}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
