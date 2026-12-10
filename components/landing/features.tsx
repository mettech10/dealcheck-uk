"use client"

import { useState } from "react"
import { Reveal } from "@/components/mz/reveal"
import { CountUp } from "@/components/mz/score"
import { TIERS } from "@/lib/tiers"

type Cat = "discovery" | "calculators" | "projections" | "ai"

const FEATURES: {
  cat: Cat
  title: string
  body: string
  icon: string
  wide?: boolean
  tags?: string[]
  bars?: boolean
}[] = [
  {
    cat: "discovery",
    wide: true,
    title: "Deal Discovery",
    body: "Scan a whole postcode area at once. Every listing is screened against area data, and the strongest candidates get a full analysis and a ranked shortlist.",
    tags: ["Postcode scan", "Ranked shortlist"],
    icon: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM20 20l-4-4",
  },
  {
    cat: "calculators",
    title: "SDLT Calculator",
    body: "Accurate Stamp Duty calculations for England & NI, including the 5% additional property surcharge for buy-to-let investors.",
    icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  },
  {
    cat: "calculators",
    title: "Mortgage Costs",
    body: "Calculate monthly payments for repayment or interest-only mortgages with customisable rates, terms, and deposit percentages.",
    icon: "M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5",
  },
  {
    cat: "calculators",
    title: "Rental Yield",
    body: "Instantly compute gross and net rental yields factoring in void periods, management fees, and all running costs.",
    icon: "M19 5L5 19M7 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
  },
  {
    cat: "projections",
    wide: true,
    title: "Cash Flow Projection",
    body: "See your monthly and annual cash flow after all expenses, with 5-year projections accounting for rent and capital growth.",
    bars: true,
    icon: "M3 17l6-6 4 4 8-8M15 7h6v6",
  },
  {
    cat: "projections",
    title: "ROI Analysis",
    body: "Cash-on-cash returns, total capital required, and a complete breakdown of every cost from SDLT to refurbishment.",
    icon: "M4 20V11M10 20V5M16 20v-7M2 20h20",
  },
  {
    cat: "ai",
    wide: true,
    title: "AI Insights",
    body: "Get an AI-generated deal score, strengths, risks, and a personalised recommendation to guide your investment decision.",
    tags: ["Deal score", "Strengths", "Risks", "Recommendation"],
    icon: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  },
  {
    cat: "ai",
    title: "Market Comparables",
    body: "Market comparables with photos, plus AI area analysis.",
    tags: ["Photos", "AI area analysis"],
    icon: "M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6M15 9h.01",
  },
  {
    cat: "ai",
    title: "HMO Rooms",
    body: "SpareRoom room listings (HMO).",
    tags: ["SpareRoom", "HMO"],
    icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  },
]

const TABS: { id: "all" | Cat; label: string }[] = [
  { id: "all", label: "All features" },
  { id: "discovery", label: "Discovery" },
  { id: "calculators", label: "Calculators" },
  { id: "projections", label: "Projections" },
  { id: "ai", label: "AI Insights" },
]

/** Decorative bar shape only (no data): the hot bar is the projection year. */
const MINI_BARS = [34, 48, 42, 62, 58, 88, 74]

const FREE_PER_MONTH = TIERS.find((t) => t.id === "free")?.freeAnalysesPerMonth ?? 3

export function SectionHead({ title, body, id }: { title: React.ReactNode; body?: React.ReactNode; id?: string }) {
  return (
    <Reveal className="mb-11 max-w-[640px]">
      <h2 id={id} className="text-[clamp(32px,4.6vw,46px)] font-extrabold leading-[1.02] tracking-[-0.03em] text-foreground">
        {title}
      </h2>
      {body && <p className="mt-3.5 text-[16.5px] leading-[1.65] text-muted-foreground">{body}</p>}
    </Reveal>
  )
}

export function Features() {
  const [tab, setTab] = useState<"all" | Cat>("all")
  const shown = FEATURES.filter((f) => tab === "all" || f.cat === tab)

  return (
    <section id="features" className="scroll-mt-20 pt-[88px]" aria-labelledby="features-h">
      <div className="wrap pb-2">
        <SectionHead
          id="features-h"
          title={
            <>
              Everything You Need
              <br />
              to Evaluate a Deal
            </>
          }
          body="From SDLT to AI-powered insights, get a comprehensive analysis of any UK property investment in seconds."
        />

        <div className="mb-10 flex flex-wrap gap-1.5" role="group" aria-label="Filter features">
          {TABS.map((t) => {
            const on = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => setTab(t.id)}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold transition-colors duration-200 ${
                  on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-10 min-[541px]:grid-cols-2 min-[901px]:grid-cols-4">
          {shown.map((f) => (
            <Reveal as="article" key={f.title} className={`min-w-0 ${f.wide ? "min-[541px]:col-span-2" : ""}`}>
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                aria-hidden
                className="mb-3 block text-foreground"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={f.icon} />
              </svg>
              <h3 className="mb-2 text-lg font-bold leading-tight tracking-[-0.02em] text-foreground">{f.title}</h3>
              <p className="text-[14.5px] leading-[1.65] text-muted-foreground">{f.body}</p>
              {f.tags && (
                <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5">
                  {f.tags.map((tg) => (
                    <span key={tg} className="text-[13px] font-medium text-muted-foreground">
                      {tg}
                    </span>
                  ))}
                </div>
              )}
              {f.bars && (
                <div className="mt-5 flex h-[74px] items-end gap-1.5" aria-hidden>
                  {MINI_BARS.map((h, k) => (
                    <i
                      key={k}
                      className={`block flex-1 rounded-t-md rounded-b-[3px] ${k === 5 ? "bg-foreground" : "bg-track"}`}
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              )}
            </Reveal>
          ))}
        </div>
      </div>

      {/* Stats band: facts about the product, nothing invented. */}
      <div className="mt-[72px] bg-band pb-16 pt-14 text-band-foreground">
        <Reveal className="wrap grid grid-cols-2 gap-7 min-[721px]:grid-cols-4">
          <div>
            <strong className="font-heading num block text-[34px] font-extrabold leading-[1.2] tracking-[-0.03em]">Apr 2025</strong>
            <span className="mt-1 block text-[13.5px] leading-normal text-band-muted">SDLT rates for England & Northern Ireland</span>
          </div>
          <div>
            <strong className="font-heading num block text-[34px] font-extrabold leading-[1.2] tracking-[-0.03em]">£0</strong>
            <span className="mt-1 block text-[13.5px] leading-normal text-band-muted">
              To start, with {FREE_PER_MONTH} free analyses a month
            </span>
          </div>
          <div>
            <strong className="font-heading num block text-[34px] font-extrabold leading-[1.2] tracking-[-0.03em]">
              <CountUp value={6} />
            </strong>
            <span className="mt-1 block text-[13.5px] leading-normal text-band-muted">
              Strategies: BTL, HMO, BRRRR, Flip, SA, Development
            </span>
          </div>
          <div>
            <strong className="font-heading num block text-[34px] font-extrabold leading-[1.2] tracking-[-0.03em]">
              <CountUp value={100} />
            </strong>
            <span className="mt-1 block text-[13.5px] leading-normal text-band-muted">Deal score out of 100</span>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
