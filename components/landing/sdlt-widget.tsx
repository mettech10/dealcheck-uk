"use client"

/**
 * SDLT widget: the free, no-sign-up calculator on the home page.
 *
 * Fields and the result sit in the open with hairline underlines. Uses the
 * shared `calculateSDLT` from lib/calculations.ts, the same engine as the
 * /analyse flow and /tools/sdlt-calculator, so figures always agree.
 */
import Link from "next/link"
import { useMemo, useState } from "react"
import { Reveal } from "@/components/mz/reveal"
import { SectionHead } from "@/components/landing/features"
import { calculateSDLT, formatCurrency } from "@/lib/calculations"
import type { BuyerType } from "@/lib/types"

const Chevron = () => (
  <svg
    viewBox="0 0 20 20"
    width="20"
    height="20"
    aria-hidden
    className="pointer-events-none absolute right-0 top-1/2 -mt-3"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 8l5 5 5-5" />
  </svg>
)

const ctl =
  "relative flex items-center gap-[3px] border-b border-input pb-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-foreground focus-within:shadow-[0_1px_0_var(--foreground)]"
const field =
  "font-heading min-h-8 w-full min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-[17px] font-bold text-foreground outline-none"

export function SdltWidget() {
  const [priceStr, setPriceStr] = useState("250000")
  const [buyerType, setBuyerType] = useState<BuyerType>("additional")
  const [rateType, setRateType] = useState<"residential" | "non-residential">("residential")

  const price = Math.max(0, Number(priceStr.replace(/,/g, "")) || 0)
  const result = useMemo(
    () => calculateSDLT(price, buyerType, rateType),
    [price, buyerType, rateType],
  )
  const effectiveRate = price > 0 ? (result.total / price) * 100 : 0
  const note =
    rateType === "non-residential"
      ? "Non-residential rates. Buyer type does not change these."
      : buyerType === "first-time"
        ? price <= 500000
          ? "First-time buyer relief applies up to £500,000."
          : "Over £500,000, so first-time buyer relief does not apply."
        : buyerType === "additional"
          ? price < 40000
            ? "Under £40,000, so no additional property surcharge."
            : "Includes the 5% surcharge on additional properties."
          : "Standard residential rates."

  return (
    <section id="sdlt" className="scroll-mt-20 pb-2 pt-[88px]" aria-labelledby="sdlt-h">
      <div className="wrap">
        <SectionHead
          id="sdlt-h"
          title="Try it: calculate your SDLT"
          body="Free tool, no sign-up. Apr 2025 rates · England & Northern Ireland · all buyer types"
        />
        <Reveal>
          <div className="grid max-w-[760px] grid-cols-1 gap-5 min-[641px]:grid-cols-3 min-[641px]:gap-8">
            <label className="block min-w-0">
              <small className="mb-1.5 block text-xs font-semibold text-muted-foreground">Purchase price</small>
              <span className={ctl}>
                <b className="font-heading text-[17px] text-foreground">£</b>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${field} num`}
                  placeholder="Enter a price"
                  value={price ? price.toLocaleString("en-GB") : ""}
                  onChange={(e) => setPriceStr(e.target.value.replace(/[^\d]/g, "").slice(0, 9))}
                />
              </span>
            </label>
            <label className="block min-w-0">
              <small className="mb-1.5 block text-xs font-semibold text-muted-foreground">Buyer type</small>
              <span className={ctl}>
                <select
                  className={`${field} cursor-pointer pr-[22px]`}
                  value={buyerType}
                  onChange={(e) => setBuyerType(e.target.value as BuyerType)}
                >
                  <option value="first-time">First-time buyer</option>
                  <option value="standard">Standard residential</option>
                  <option value="additional">Investment / additional</option>
                </select>
                <Chevron />
              </span>
            </label>
            <label className="block min-w-0">
              <small className="mb-1.5 block text-xs font-semibold text-muted-foreground">Property type</small>
              <span className={ctl}>
                <select
                  className={`${field} cursor-pointer pr-[22px]`}
                  value={rateType}
                  onChange={(e) => setRateType(e.target.value as "residential" | "non-residential")}
                >
                  <option value="residential">Residential</option>
                  <option value="non-residential">Non-residential / mixed</option>
                </select>
                <Chevron />
              </span>
            </label>
          </div>

          <div className="mt-10 flex max-w-[760px] flex-wrap items-end justify-between gap-x-8 gap-y-3.5" aria-live="polite">
            <div>
              <span className="block text-[13.5px] text-muted-foreground">Your SDLT</span>
              <b className="font-heading num mt-1.5 block text-[40px] font-extrabold leading-none tracking-[-0.03em] text-foreground">
                {formatCurrency(result.total)}
              </b>
            </div>
            <span className="max-w-[380px] text-[13.5px] text-muted-foreground">
              Effective rate {effectiveRate.toFixed(2)}% · {note}
            </span>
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
