"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlertTriangle, Loader2, Sparkles } from "lucide-react"
import { AdvisorFlagList, AdvisorVerdictBadge } from "@/components/advisor/advisor-flags"
import { AdvisorMarkdown } from "@/components/advisor/advisor-markdown"
import { AdvisorDisclaimerNote } from "@/components/advisor/advisor-panel"
import { useAdvisor } from "@/components/advisor/advisor-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AdvisorClientError, requestAdvisorReview } from "@/lib/advisor/client"
import { ADVISOR_UNAVAILABLE_MESSAGE, ADVISOR_UPGRADE_HREF, advisorUsageLabel } from "@/lib/advisor/copy"
import type { AdvisorReview } from "@/lib/advisor/types"

export type AdvisorReviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "rate_limit"; message: string; upgradeHref: string; used: number | null; limit: number | null }
  | { status: "unauthorized"; message: string }
  | { status: "error"; message: string }
  | { status: "ready"; review: AdvisorReview }

export function reviewStateFromError(err: unknown): Exclude<AdvisorReviewState, { status: "idle" | "loading" | "ready" }> {
  if (err instanceof AdvisorClientError) {
    if (err.kind === "rate_limit") {
      return {
        status: "rate_limit",
        message: err.message,
        upgradeHref: err.upgradeHref || ADVISOR_UPGRADE_HREF,
        used: err.used,
        limit: err.limit,
      }
    }
    if (err.kind === "unauthorized") return { status: "unauthorized", message: err.message }
    if (err.kind === "error") return { status: "error", message: err.message }
  }
  return { status: "unavailable", message: ADVISOR_UNAVAILABLE_MESSAGE }
}

export function AdvisorReviewBody({
  state,
  onAsk,
  onRetry,
}: {
  state: AdvisorReviewState
  onAsk?: () => void
  onRetry?: () => void
}) {
  return (
    <Card data-advisor-review className="print:break-inside-avoid">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <CardTitle className="text-sm">Advisor review</CardTitle>
          </div>
          {state.status === "ready" ? (
            <AdvisorVerdictBadge verdict={state.review.verdict} label={state.review.verdict_label} />
          ) : null}
        </div>
        <CardDescription>Indicative read of this deal. Not a decision to buy.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.status === "loading" ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Reviewing this deal…
          </div>
        ) : null}

        {state.status === "idle" ? (
          <p className="text-sm text-muted-foreground">
            Advisor review runs against a saved deal. Open this analysis from a deal to load the
            verdict, or ask a question in the Advisor.
          </p>
        ) : null}

        {state.status === "unavailable" ? (
          <div data-advisor-state="unavailable" role="status" className="flex flex-col gap-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-foreground">Advisor unavailable</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  The review didn&apos;t come back. Metalyzi did not substitute its own answer.
                </p>
              </div>
            </div>
            {onRetry ? (
              <Button type="button" size="sm" variant="outline" className="w-fit print:hidden" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}

        {state.status === "rate_limit" ? (
          <div data-advisor-state="rate-limit" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
            <p className="text-sm text-foreground">{state.message}</p>
            {advisorUsageLabel(state.used, state.limit) ? (
              <p data-advisor-quota className="mt-1 text-sm font-medium text-foreground">
                {advisorUsageLabel(state.used, state.limit)}
              </p>
            ) : null}
            <Link
              href={state.upgradeHref}
              className="mt-1 inline-flex text-sm font-medium text-primary underline"
            >
              Upgrade to Pro
            </Link>
          </div>
        ) : null}

        {state.status === "unauthorized" ? (
          <div className="text-sm text-muted-foreground">
            <p>{state.message}</p>
            <Link href="/login" className="mt-1 inline-flex font-medium text-primary underline">
              Sign in
            </Link>
          </div>
        ) : null}

        {state.status === "error" ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-destructive">{state.message}</p>
            {onRetry ? (
              <Button type="button" size="sm" variant="outline" className="w-fit print:hidden" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}

        {state.status === "ready" ? (
          <>
            {state.review.source === "fallback" ? (
              <p className="text-xs text-muted-foreground">Based on the stored figures.</p>
            ) : null}
            {state.review.explanation ? (
              <AdvisorMarkdown source={state.review.explanation} className="space-y-2 text-sm leading-relaxed" />
            ) : null}
            <AdvisorFlagList flags={state.review.flags} />
            {state.review.missing_data.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Missing data
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                  {state.review.missing_data.map((item) => (
                    <li key={item} data-advisor-missing>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <AdvisorDisclaimerNote text={state.review.disclaimer} />
          </>
        ) : null}

        {onAsk ? (
          <Button type="button" size="sm" variant="outline" className="w-fit print:hidden" onClick={onAsk}>
            <Sparkles className="size-3.5" />
            Ask the Advisor
          </Button>
        ) : null}

        {state.status !== "ready" ? <AdvisorDisclaimerNote /> : null}
      </CardContent>
    </Card>
  )
}

export function AdvisorReviewCard({ dealId }: { dealId?: string | null }) {
  const advisor = useAdvisor()
  const [state, setState] = useState<AdvisorReviewState>(dealId ? { status: "loading" } : { status: "idle" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!advisor.enabled) return
    if (!dealId) {
      setState({ status: "idle" })
      return
    }
    let cancelled = false
    setState({ status: "loading" })
    requestAdvisorReview(dealId)
      .then((review) => {
        if (!cancelled) setState({ status: "ready", review })
      })
      .catch((err) => {
        if (!cancelled) setState(reviewStateFromError(err))
      })
    return () => {
      cancelled = true
    }
  }, [advisor.enabled, dealId, attempt])

  if (!advisor.enabled) return null

  return (
    <AdvisorReviewBody
      state={state}
      onAsk={() => advisor.openAdvisor({ dealId: dealId ?? null })}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  )
}
