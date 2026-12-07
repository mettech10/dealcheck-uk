"use client"

import { useState } from "react"
import { ThumbsDown, ThumbsUp } from "lucide-react"

export interface DealFeedbackProps {
  targetType: "analysis" | "marketplace_deal" | "advisor_message"
  targetId?: string | null
  strategy?: string | null
  methodologyVersion?: string | null
  scoreTotal?: number | null
}

export function DealFeedback({
  targetType,
  targetId,
  strategy,
  methodologyVersion,
  scoreTotal,
}: DealFeedbackProps) {
  const [rating, setRating] = useState<"positive" | "negative" | null>(null)
  const [comment, setComment] = useState("")
  const [status, setStatus] = useState<"idle" | "saving" | "sent" | "error">("idle")

  async function send() {
    if (!rating) return
    setStatus("saving")
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId: targetId ?? null,
          rating,
          comment: comment.trim() || null,
          strategy: strategy ?? null,
          methodologyVersion: methodologyVersion ?? null,
          scoreTotal: scoreTotal ?? null,
        }),
      })
      setStatus(res.ok ? "sent" : "error")
    } catch {
      setStatus("error")
    }
  }

  return (
    <section className="rounded-xl border border-border/70 bg-card p-4" data-deal-feedback>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-foreground">Was this useful?</p>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Thumbs up"
            aria-pressed={rating === "positive"}
            disabled={status === "saving"}
            onClick={() => setRating("positive")}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm ${
              rating === "positive" ? "border-emerald-500 bg-emerald-500/10 text-emerald-700" : "border-border text-foreground"
            }`}
          >
            <ThumbsUp className="size-4" />
            Yes
          </button>
          <button
            type="button"
            aria-label="Thumbs down"
            aria-pressed={rating === "negative"}
            disabled={status === "saving"}
            onClick={() => setRating("negative")}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm ${
              rating === "negative" ? "border-red-500 bg-red-500/10 text-red-700" : "border-border text-foreground"
            }`}
          >
            <ThumbsDown className="size-4" />
            No
          </button>
        </div>
      </div>
      <label className="mt-3 block text-xs text-muted-foreground" htmlFor={`feedback-${targetType}-${targetId ?? "none"}`}>
        Optional comment
        <textarea
          id={`feedback-${targetType}-${targetId ?? "none"}`}
          maxLength={1000}
          value={comment}
          onChange={(event) => setComment(event.target.value.slice(0, 1000))}
          rows={2}
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
          placeholder="What should we look at?"
        />
      </label>
      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
        <button
          type="button"
          onClick={send}
          disabled={!rating || status === "saving"}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
        >
          Send feedback
        </button>
        <span>{comment.length}/1000</span>
        <span>
          {status === "sent" && "Thanks, that has been recorded."}
          {status === "error" && "Feedback could not be saved. Try again."}
          {status === "saving" && "Sending…"}
        </span>
      </div>
    </section>
  )
}
