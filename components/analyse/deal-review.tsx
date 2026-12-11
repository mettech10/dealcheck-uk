"use client"

/**
 * Deal review — under the Deal summary on the results page.
 *
 * The checks (lib/deal-review/checks.ts) are worked out here in the
 * browser, so they show straight away for every user at no cost. The
 * written review comes from /api/deal-review once the analysis has
 * settled; when it's switched off or unavailable, only the checks show.
 */

import { useEffect, useMemo, useState } from "react"
import { Check, Copy } from "lucide-react"
import { Reveal } from "@/components/mz/reveal"
import {
  itemsToLookAt,
  reviewDeal,
  reviewStatusLine,
  type ReviewEvidence,
  type ReviewItem,
  type ReviewStatus,
} from "@/lib/deal-review/checks"
import { PROPOSAL_HEADINGS, proposalPlainText, type ReviewWriteUp } from "@/lib/deal-review/prompt"
import type { BackendResults, CalculationResults, PropertyFormData } from "@/lib/types"

const STATUS_WORD: Record<ReviewStatus, string> = {
  pass: "Pass",
  fail: "Look at this",
  missing: "Missing",
  assumed: "No evidence",
  check: "You check",
}

const DOT: Record<ReviewStatus, string> = {
  pass: "bg-chart-up",
  fail: "bg-chart-down",
  missing: "bg-warning",
  assumed: "bg-warning",
  check: "border border-muted-foreground bg-transparent",
}

function ItemRow({ item }: { item: ReviewItem }) {
  return (
    <li className="flex gap-3 border-b border-border py-3 last:border-b-0">
      <span aria-hidden className={`mt-[7px] size-2 shrink-0 rounded-full ${DOT[item.status]}`} />
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug text-foreground">
          {item.label}
          <span className="sr-only"> — {STATUS_WORD[item.status]}</span>
        </p>
        {item.status !== "check" && (
          <p className="mt-0.5 text-[14px] leading-relaxed text-muted-foreground">{item.detail}</p>
        )}
      </div>
      <span className="ml-auto shrink-0 pl-3 text-[12.5px] text-muted-foreground" aria-hidden>
        {STATUS_WORD[item.status]}
      </span>
    </li>
  )
}

type AiState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; review: ReviewWriteUp }
  | { kind: "unavailable"; reason: string }

const UNAVAILABLE_TEXT: Record<string, string> = {
  limit_reached: "You've reached today's limit for written reviews. The checks above are still complete.",
  busy_today: "Written reviews are busy today. The checks above are still complete.",
}

export function DealReviewPanel({
  data,
  results,
  backendData,
  evidence,
  settled,
}: {
  data: PropertyFormData
  results: CalculationResults
  backendData?: BackendResults | null
  evidence?: ReviewEvidence
  /** False while the analysis is still loading; the write-up waits for it. */
  settled: boolean
}) {
  const review = useMemo(
    () => reviewDeal(data, results, backendData ?? null, evidence ?? {}),
    [data, results, backendData, evidence],
  )
  const lookAt = useMemo(() => itemsToLookAt(review), [review])
  const passed = review.items.filter((i) => i.status === "pass")
  const youCheck = review.items.filter((i) => i.status === "check")
  const [showPassed, setShowPassed] = useState(false)
  const [ai, setAi] = useState<AiState>({ kind: "idle" })
  const [copied, setCopied] = useState(false)

  // Ask for the write-up once the inputs have stopped changing for a moment.
  const payload = useMemo(
    () => JSON.stringify({ data, backend: backendData ?? null, evidence: evidence ?? {} }),
    [data, backendData, evidence],
  )
  useEffect(() => {
    if (!settled) return
    const ctl = new AbortController()
    const timer = setTimeout(async () => {
      setAi({ kind: "loading" })
      try {
        const res = await fetch("/api/deal-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          signal: ctl.signal,
        })
        const j = (await res.json().catch(() => ({}))) as { available?: boolean; review?: ReviewWriteUp; reason?: string }
        if (ctl.signal.aborted) return
        setAi(j.available && j.review ? { kind: "ready", review: j.review } : { kind: "unavailable", reason: j.reason ?? "error" })
      } catch {
        if (!ctl.signal.aborted) setAi({ kind: "unavailable", reason: "error" })
      }
    }, 2500)
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [payload, settled])

  const copyProposal = async () => {
    if (ai.kind !== "ready") return
    try {
      await navigator.clipboard.writeText(proposalPlainText(ai.review))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  return (
    <Reveal as="section" aria-labelledby="deal-review-h" className="-mt-6 max-w-[860px] pb-14">
      <h2 id="deal-review-h" className="eyebrow">
        Deal review
      </h2>
      <p className="mt-3 text-[18px] font-medium leading-snug text-foreground">{reviewStatusLine(review)}</p>

      {ai.kind === "ready" && (
        <p className="mt-2 text-[16px] leading-[1.6] text-foreground">{ai.review.verdict}</p>
      )}
      {ai.kind === "loading" && (
        <p className="mt-2 flex items-center gap-2 text-[14px] text-muted-foreground" role="status">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-muted-foreground" />
          Writing the review…
        </p>
      )}

      {lookAt.length > 0 && (
        <div className="mt-6">
          <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">To look at</h3>
          <ul className="mt-1">{lookAt.map((i) => <ItemRow key={i.id} item={i} />)}</ul>
        </div>
      )}

      {youCheck.length > 0 && (
        <div className="mt-6">
          <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">You need to check</h3>
          <ul className="mt-1">{youCheck.map((i) => <ItemRow key={i.id} item={i} />)}</ul>
        </div>
      )}

      {passed.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowPassed((v) => !v)}
            aria-expanded={showPassed}
            className="text-[14px] font-medium text-foreground underline underline-offset-4"
          >
            {showPassed ? "Hide" : "Show"} {passed.length} passed check{passed.length === 1 ? "" : "s"}
          </button>
          {showPassed && <ul className="mt-1">{passed.map((i) => <ItemRow key={i.id} item={i} />)}</ul>}
        </div>
      )}

      {ai.kind === "ready" && (
        <div className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h3 className="font-heading text-[22px] leading-tight text-foreground">Written proposal</h3>
            <button
              type="button"
              onClick={copyProposal}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-[13.5px] font-medium text-foreground hover:bg-quiet"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            A draft from the figures above. Edit it before you share it. It isn&apos;t financial advice.
          </p>
          <div className="mt-5 flex flex-col gap-5">
            {PROPOSAL_HEADINGS.filter((h) => ai.review.proposal[h.key]).map((h) => (
              <div key={h.key}>
                <h4 className="text-[14px] font-semibold text-foreground">{h.title}</h4>
                <p className="mt-1 text-[15px] leading-[1.65] text-foreground">{ai.review.proposal[h.key]}</p>
              </div>
            ))}
          </div>
          {ai.review.doubleCheck.length > 0 && (
            <div className="mt-6">
              <h4 className="text-[14px] font-semibold text-foreground">Double-check before you go further</h4>
              <ul className="mt-1.5 list-disc pl-5 text-[15px] leading-[1.65] text-foreground">
                {ai.review.doubleCheck.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {ai.kind === "unavailable" && UNAVAILABLE_TEXT[ai.reason] && (
        <p className="mt-6 text-[14px] text-muted-foreground">{UNAVAILABLE_TEXT[ai.reason]}</p>
      )}
      {ai.kind === "unavailable" && !UNAVAILABLE_TEXT[ai.reason] && ai.reason !== "off" && ai.reason !== "unauthenticated" && (
        <p className="mt-6 text-[14px] text-muted-foreground">Written review not available right now. The checks above are still complete.</p>
      )}
    </Reveal>
  )
}
