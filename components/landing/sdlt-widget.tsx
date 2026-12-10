"use client"

/**
 * SDLT widget: the free, no-sign-up calculator on the home page.
 *
 * SDLT only. Purchase price is a slider (£50,000 to £500,000, £5,000
 * steps) kept in sync with a typed box, so an exact price, or one outside
 * the slider's range, can still be entered. Buyer type is two pills with
 * their own state (nothing to do with the feature filter above). Uses the
 * shared `calculateSDLT` from lib/calculations.ts, the same engine as the
 * /analyse flow and /tools/sdlt-calculator, so figures always agree.
 */
import Link from "next/link"
import { useMemo, useState } from "react"
import { Reveal } from "@/components/mz/reveal"
import { SectionHead } from "@/components/landing/features"
import { calculateSDLT, formatCurrency } from "@/lib/calculations"

const MIN = 50_000
const MAX = 500_000
const STEP = 5_000
const TICKS = 10

type Buyer = "standard" | "additional"
const BUYERS: { id: Buyer; label: string }[] = [
  { id: "standard", label: "Standard" },
  { id: "additional", label: "Additional property" },
]

export function SdltWidget() {
  const [price, setPrice] = useState(250_000)
  const [buyerType, setBuyerType] = useState<Buyer>("additional")

  const result = useMemo(() => calculateSDLT(price, buyerType, "residential"), [price, buyerType])
  const effectiveRate = price > 0 ? (result.total / price) * 100 : 0
  const clamped = Math.min(MAX, Math.max(MIN, price))
  const pct = ((clamped - MIN) / (MAX - MIN)) * 100
  const note =
    buyerType === "additional"
      ? price > 0 && price < 40_000
        ? "Apr 2025 rates, additional property (no surcharge under £40,000)"
        : "Apr 2025 rates, additional property"
      : "Apr 2025 rates, standard buyer"

  return (
    <section id="sdlt" className="scroll-mt-20 pb-2 pt-[88px]" aria-labelledby="sdlt-h">
      <div className="wrap">
        <SectionHead
          id="sdlt-h"
          title="Try it — calculate your SDLT"
          body="Free tool — no sign-up. Apr 2025 rates · England & Northern Ireland · all buyer types"
        />
        <Reveal>
          <div className="max-w-[760px]">
            {/* Purchase price: slider + synced typed box */}
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <label htmlFor="sdlt-price-range" className="block text-[13px] font-semibold text-muted-foreground">
                  Purchase Price
                </label>
                <output
                  htmlFor="sdlt-price-range sdlt-price-input"
                  className="font-heading num mt-1.5 block text-[22px] font-extrabold leading-none tracking-[-0.02em] text-foreground"
                >
                  {price > 0 ? formatCurrency(price) : "£0"}
                </output>
              </div>
              <label className="flex min-h-11 w-[168px] items-center gap-1 rounded-full bg-quiet px-4 focus-within:ring-2 focus-within:ring-ring/40">
                <span className="sr-only">Type an exact purchase price</span>
                <b className="text-[15px] text-foreground" aria-hidden>£</b>
                <input
                  id="sdlt-price-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  className="num min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-foreground outline-none"
                  value={price ? price.toLocaleString("en-GB") : ""}
                  placeholder="Exact price"
                  onChange={(e) => setPrice(Number(e.target.value.replace(/[^\d]/g, "").slice(0, 9)) || 0)}
                />
              </label>
            </div>

            <input
              id="sdlt-price-range"
              type="range"
              min={MIN}
              max={MAX}
              step={STEP}
              value={clamped}
              onChange={(e) => setPrice(Number(e.target.value))}
              aria-valuetext={formatCurrency(price)}
              className="mz-range mt-5 w-full"
              style={{ ["--pct" as string]: `${pct}%` }}
            />
            <div className="mt-2 flex justify-between px-[2px]" aria-hidden>
              {Array.from({ length: TICKS }, (_, i) => (
                <span key={i} className="h-2 w-px bg-input" />
              ))}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 min-[641px]:grid-cols-2 min-[641px]:gap-8">
              <div>
                <span id="sdlt-buyer" className="block text-[13px] font-semibold text-muted-foreground">
                  Buyer Type
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-labelledby="sdlt-buyer">
                  {BUYERS.map((b) => {
                    const on = buyerType === b.id
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setBuyerType(b.id)}
                        className={`min-h-11 rounded-full px-[18px] text-[15px] font-semibold transition-colors duration-200 ${
                          on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {b.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div>
                <span className="block text-[13px] font-semibold text-muted-foreground">Property Type</span>
                <span className="font-heading mt-2 flex min-h-11 items-center text-[17px] font-bold text-foreground">
                  England &amp; NI
                </span>
              </div>
            </div>

            <div className="mt-10" aria-live="polite">
              <span className="block text-[13.5px] text-muted-foreground">Your SDLT</span>
              <b className="font-heading num mt-1.5 block text-[44px] font-extrabold leading-none tracking-[-0.03em] text-foreground">
                {formatCurrency(result.total)}
              </b>
              <span className="mt-3 block text-[13.5px] text-muted-foreground">
                Effective rate {effectiveRate.toFixed(2)}% · {note}
              </span>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href={`/analyse?purchasePrice=${price}&buyerType=${buyerType}`}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-cta px-[22px] text-[14.5px] font-bold text-cta-foreground transition-[background-color,transform] duration-200 hover:bg-cta-hover active:scale-[0.98] motion-reduce:active:scale-100 dark:bg-primary dark:text-primary-foreground"
            >
              Get the full analysis <span className="mz-arrow" aria-hidden>→</span>
            </Link>
            <Link
              href="/tools/sdlt-calculator"
              className="inline-flex min-h-12 items-center rounded-full bg-quiet px-[22px] text-[14.5px] font-semibold text-foreground transition-colors hover:bg-quiet-hover"
            >
              Full calculator
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
