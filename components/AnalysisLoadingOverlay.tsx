"use client"

/**
 * AnalysisLoadingOverlay: full-screen cover while a deal is analysed.
 *
 * Lists the checks the analysis actually runs, one row each, appearing in
 * turn. A row shows a spinner while its check is running and a tick only
 * when the loading tracker says that source has really returned, so the
 * list never claims progress it doesn't have. When every row has ticked,
 * the page holds the overlay a moment so the finished list is seen, then
 * opens the results.
 *
 * Solid background, not a blur: half-loaded figures must not show through.
 */

import { useEffect, useState } from "react"
import { Check } from "lucide-react"
import type { SourceKey } from "@/lib/useLoadingTracker"
import type { InvestmentType } from "@/lib/types"

interface Step {
  key: SourceKey
  label: string
  detail: string
}

export function analysisSteps(type: InvestmentType | null | undefined, postcode: string | null): Step[] {
  const area = postcode ? ` for ${postcode}` : ""
  const income =
    type === "hmo"
      ? "Room rents, bills and licence costs"
      : type === "r2sa"
      ? "Nightly rates, occupancy and platform fees"
      : type === "flip"
      ? "Resale value, refurb and selling costs"
      : type === "development"
      ? "Build costs, sales values and finance"
      : "Rent, running costs and mortgage"
  return [
    // Worked out in the browser before the server call, so these tick first.
    { key: "calculations", label: "Costs and stamp duty", detail: "Price, SDLT, fees and refurb" },
    { key: "calculations", label: "Cash flow and yields", detail: income },
    // Returned together by the analysis request.
    { key: "article4", label: "Planning rules", detail: `Article 4 directions${area}` },
    { key: "benchmarks", label: "Area data", detail: "Local sales, rents and the regional benchmark" },
    { key: "aiDealAnalysis", label: "AI review", detail: "Strengths, risks and the written analysis" },
    { key: "benchmarks", label: "Deal score", detail: "Scored out of 100 from the figures and area data" },
  ]
}

const STAGGER_MS = 220

export function AnalysisLoadingOverlay({
  status,
  investmentType,
  address,
  postcode,
}: {
  /** Live tracker status: true once a source has returned. */
  status?: Partial<Record<SourceKey, boolean>>
  investmentType?: InvestmentType | null
  address?: string | null
  postcode?: string | null
}) {
  const steps = analysisSteps(investmentType, postcode ?? null)
  const [shown, setShown] = useState(0)
  const [seconds, setSeconds] = useState(0)

  // Rows appear one after another.
  useEffect(() => {
    if (shown >= steps.length) return
    const id = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 80 : STAGGER_MS)
    return () => clearTimeout(id)
  }, [shown, steps.length])

  // Real elapsed time. No guess at how long is left.
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const doneCount = steps.filter((s) => status?.[s.key]).length
  const allDone = doneCount === steps.length

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background px-6 py-10"
      role="status"
      aria-live="polite"
      aria-busy={!allDone}
    >
      <div className="w-full max-w-[460px]">
        <p className="eyebrow">{allDone ? "Analysis ready" : "Analysing deal"}</p>
        <h2 className="mt-2 font-heading text-[clamp(24px,5vw,32px)] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground [overflow-wrap:anywhere]">
          {address || "Your deal"}
        </h2>
        <p className="num mt-2 text-sm text-muted-foreground">
          {allDone ? "Opening your results…" : `${doneCount} of ${steps.length} checks done · ${seconds}s`}
        </p>

        <ol className="mt-7 border-t border-border">
          {steps.slice(0, shown).map((s, i) => {
            const done = !!status?.[s.key]
            return (
              <li
                key={s.label}
                className="flex items-center gap-4 border-b border-border py-3.5 animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none"
              >
                <span
                  aria-hidden
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ${
                    done ? "bg-foreground text-background" : "border border-border"
                  }`}
                >
                  {done ? (
                    <Check className="size-4 animate-in zoom-in-50 duration-200" strokeWidth={3} />
                  ) : (
                    <svg
                      className="size-4 animate-spin text-foreground motion-reduce:animate-none"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      style={{ animationDelay: `${i * 90}ms` }}
                    >
                      <circle cx="12" cy="12" r="9" opacity="0.15" />
                      <path d="M12 3a9 9 0 0 1 9 9" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-foreground">{s.label}</span>
                  <span className="block text-[13px] text-muted-foreground">{s.detail}</span>
                </span>
                <span className="sr-only">{done ? "done" : "running"}</span>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
