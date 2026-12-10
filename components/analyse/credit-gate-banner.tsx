"use client"

/**
 * Credit gate banner — isolated client island shown above the analyse
 * form when the user is blocked or down to their last credit.
 *
 * Why this lives in its own file (not as a hook on the parent):
 *   Stage F (commit 4de38c2) added useCreditGate as a third React
 *   hook inside the AnalysePage component body, alongside the
 *   existing useUserPermissions + useAnalysisAccess. In production
 *   builds this combination tripped a TDZ ("Cannot access 'eb'
 *   before initialization") — almost certainly a webpack chunking
 *   interaction between the three similar fetch-on-mount hooks
 *   getting deduplicated / reordered at minification time. Isolating
 *   the fetch into its own component file with NO shared
 *   dependencies on the other hooks lets the bundler give it its
 *   own chunk and dodges whatever the collision was.
 *
 * The component is intentionally fetch-direct (no shared hook from
 * lib/useCreditGate) for the same reason. The cost is one extra
 * /api/user/credits request when the page also mounts the navbar
 * CreditsPill — cheap, and pricier than the alternative of bringing
 * back the bug.
 *
 * Renders nothing in the happy path (unlimited / 2+ credits). On
 * blocked state, the prominent amber block + Buy/Pro CTAs are the
 * primary user signal. Server-side 402 from /api/analyse still
 * catches anyone who submits anyway.
 */

import { useEffect, useState } from "react"
import { openCheckout } from "@/lib/stripe"
import { TIERS_BY_ID } from "@/lib/tiers"
import { TRIAL_DAYS, ukDate } from "@/lib/trial"

const PRO_PRICE = TIERS_BY_ID.pro.price
const PPA_PRICE = TIERS_BY_ID.pay_per_analysis.price

interface CreditState {
  authenticated: boolean
  tier: string
  isUnlimited: boolean
  creditBalance: number
  freeUsed: number
  freeLimit: number
  canAnalyse: boolean
  graceEndsAt?: string | null
}

export function CreditGateBanner() {
  const [state, setState] = useState<CreditState | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch("/api/user/credits")
      .then((r) => (r.ok ? (r.json() as Promise<CreditState>) : null))
      .then((d) => {
        if (!cancelled && d) setState(d)
      })
      .catch(() => {
        /* silent — banner just stays hidden if the fetch fails;
           server-side 402 is still the safety net */
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Loading or unauth → render nothing. Anonymous users hit the
  // existing not-logged-in modal on submit, no need to pre-empt.
  if (!state || !state.authenticated) return null

  // Unlimited (Pro / Enterprise) → no message.
  if (state.isUnlimited) return null

  // Legacy Free user inside their no-card 14 days: say when it ends.
  if (state.graceEndsAt) {
    const lastDay = new Date(new Date(state.graceEndsAt).getTime() - 1)
    return (
      <div className="mb-6 flex flex-col gap-3 border-l-2 border-border py-1 pl-4 text-sm text-foreground">
        <p className="font-medium">
          Metalyzi no longer has a Free plan. You can keep analysing until {ukDate(lastDay)}. After that, start the
          Pro free trial or buy single analyses (£{PPA_PRICE} each).
        </p>
      </div>
    )
  }

  const blocked = !state.canAnalyse
  const oneLeft = state.creditBalance === 1
  if (!blocked && !oneLeft) return null

  if (blocked) {
    return (
      <div className="mb-6 flex flex-col gap-3 border-l-2 border-warning py-1 pl-4 text-sm text-foreground">
        <p className="font-medium">
          {state.tier === "free"
            ? `Start your ${TRIAL_DAYS}-day free Pro trial, or buy a single analysis, to run this deal.`
            : `You're out of analysis credits. Buy one (£${PPA_PRICE}) or start the ${TRIAL_DAYS}-day free Pro trial to continue.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {/* Direct-to-Stripe buttons. /pricing isn't a separate route
              (pricing lives on the homepage as <section id="pricing">),
              so the previous Link href="/pricing" 404'd. Opening
              Stripe checkout straight away is the right UX anyway —
              one click to pay, no extra navigation. */}
          <button
            type="button"
            onClick={() => openCheckout("pro")}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-cta px-4 text-xs font-bold text-cta-foreground transition-colors hover:bg-cta-hover"
          >
            Start {TRIAL_DAYS}-day free trial
          </button>
          <button
            type="button"
            onClick={() => openCheckout("pay_per_analysis")}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-quiet px-4 text-xs font-semibold text-foreground transition-colors hover:bg-quiet-hover"
          >
            Buy 1 Analysis — £{PPA_PRICE}
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Trial: card taken today, nothing charged for {TRIAL_DAYS} days, then £{PRO_PRICE} a month. Cancel anytime
          before then and you won&apos;t be charged.
        </p>
      </div>
    )
  }

  // oneLeft path
  return (
    <div className="mb-6 border-l-2 border-warning py-1 pl-4 text-sm text-foreground">
      You have <strong>1</strong> analysis credit remaining.
    </div>
  )
}
