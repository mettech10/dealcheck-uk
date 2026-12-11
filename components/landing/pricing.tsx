"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ChevronDown, ChevronUp, Lock } from "lucide-react"
import { Reveal } from "@/components/mz/reveal"
import { SectionHead } from "@/components/landing/features"
import { openCheckout } from "@/lib/stripe"
import { priceFor, type BillingInterval } from "@/lib/pricing"
import { TRIAL_DAYS } from "@/lib/trial"
import { TIERS } from "@/lib/tiers"
import type { Viewer } from "@/lib/viewer"

/** Number of feature rows shown before the "Show more" toggle kicks in.
 *  Picked to fit comfortably on one screen at typical laptop sizes
 *  without dwarfing the CTA. */
const COLLAPSED_FEATURES = 5

/**
 * Pricing — 4 tiers. Free / Pay Per Analysis / Pro / Enterprise.
 *
 * Tier metadata is canonical in lib/tiers.ts so the same definitions are
 * used by checkout routes, usage gates, account page and feature flags.
 * Keep this file presentation-only.
 *
 * Stripe price IDs come from env (NEXT_PUBLIC_STRIPE_PRICE_PAY_PER_DEAL,
 * NEXT_PUBLIC_STRIPE_PRICE_PRO). Enterprise has no Stripe price — it's a
 * mailto: contact CTA.
 */
const PRO_MONTH = priceFor("pro", "month")!
const PRO_YEAR = priceFor("pro", "year")!
const PPA = priceFor("pay_per_analysis", "month")!

export function Pricing({ viewer = "guest" }: { viewer?: Viewer }) {
  const [interval, setBilling] = useState<BillingInterval>("month")
  return (
    <section id="pricing" className="scroll-mt-20 pb-2 pt-[88px]" aria-labelledby="pricing-h">
      <div className="wrap">
        <SectionHead
          id="pricing-h"
          title={
            <>
              Simple, Transparent
              <br />
              Pricing
            </>
          }
          body={
            viewer === "guest"
              ? `Try Pro free for ${TRIAL_DAYS} days. Pay when you need a one-off. Subscribe when you go all-in.`
              : "Pay when you need a one-off. Subscribe when you go all-in."
          }
        />
        <p className="-mt-6 mb-8 text-[13.5px] text-muted-foreground">
          Payments processed securely by Stripe. Pro subscriptions cancellable anytime.
        </p>

        {/* Monthly / Yearly applies to Pro only. Yearly = 12 months for
            the price of 10 (lib/pricing.ts). */}
        <div className="mb-10">
          <div className="inline-flex rounded-full bg-quiet p-1" role="group" aria-label="Billing period">
            {(["month", "year"] as const).map((v) => {
              const on = interval === v
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setBilling(v)}
                  className={`min-h-10 rounded-full px-5 text-sm font-semibold transition-colors duration-200 ${
                    on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {v === "month" ? "Monthly" : "Yearly"}
                </button>
              )
            })}
          </div>
          <p className="mt-3 text-[13px] text-faint" aria-live="polite">
            {interval === "month"
              ? `Pro is ${TRIAL_DAYS} days free, then billed monthly · cancel anytime. Pay Per Analysis stays ${PPA.display} per analysis either way.`
              : `Pro is ${TRIAL_DAYS} days free, then billed yearly at ${PRO_YEAR.display} (2 months free) · cancel anytime, and Pro runs to the end of the year paid. Pay Per Analysis stays ${PPA.display} per analysis either way.`}
          </p>
        </div>

        {/* Plans in the open; Pro is marked by a thin navy line. The
            negative margin lines the plan text up with the page edge. */}
        <div className="grid grid-cols-1 items-stretch gap-x-3.5 gap-y-9 min-[561px]:grid-cols-2 min-[1021px]:-mx-[23px] min-[1021px]:grid-cols-3">
          {TIERS.map((tier) => (
            <PricingCard key={tier.id} tier={tier} interval={interval} viewer={viewer} />
          ))}
        </div>
      </div>
    </section>
  )
}

function PricingCard({
  tier,
  interval,
  viewer,
}: {
  tier: (typeof TIERS)[number]
  interval: BillingInterval
  viewer: Viewer
}) {
  const label = tier.highlighted ? "Recommended" : tier.badge
  const yearly = tier.id === "pro" && interval === "year"
  return (
    <Reveal
      className={`flex min-w-0 flex-col rounded-[20px] border p-[22px] ${
        tier.highlighted ? "border-foreground" : "border-transparent"
      }`}
    >
      {label && <span className="mb-2.5 block text-xs font-bold text-foreground">{label}</span>}
      <h3 className="text-[17px] font-bold leading-tight text-foreground">{tier.name}</h3>
      <p className="mt-1.5 text-[14.5px] leading-[1.65] text-muted-foreground">{tier.description}</p>

      <div className="font-heading num mb-0.5 mt-3 text-[38px] font-extrabold leading-[1.15] tracking-[-0.04em] text-foreground">
        {tier.priceLabel ? (
          tier.priceLabel
        ) : yearly ? (
          <>
            {PRO_YEAR.display}{" "}
            <small className="text-[15px] font-semibold tracking-normal">/year</small>
          </>
        ) : (
          <>
            £{tier.price}{" "}
            <small className="text-[15px] font-semibold tracking-normal">/{tier.period}</small>
          </>
        )}
      </div>

      {yearly && (
        <p className="text-[13px] text-muted-foreground">
          {PRO_YEAR.monthlyEquivalent} a month · save {PRO_YEAR.saving} on {PRO_MONTH.display} monthly
        </p>
      )}

      <FeatureList features={tier.features} />

      <PricingCta tier={tier} interval={interval} viewer={viewer} />

      {tier.footnote && (
        <p className="mt-3 text-[12.5px] leading-[1.65] text-muted-foreground">
          {yearly ? `${TRIAL_DAYS} days free, then billed yearly · cancel anytime` : tier.footnote}
        </p>
      )}
    </Reveal>
  )
}

/** Collapsible feature list — shows the first COLLAPSED_FEATURES rows
 *  and reveals the rest behind a toggle. Cards with few features
 *  render the full list with no toggle (Pro, Enterprise, PPA are all
 *  well below the cap after the 2026-05 copy trim — only Free needs
 *  the toggle today, but the behaviour is per-card so any tier that
 *  grows past the cap stays compact automatically). */
function FeatureList({
  features,
}: {
  features: (typeof TIERS)[number]["features"]
}) {
  const [expanded, setExpanded] = useState(false)
  const overflowing = features.length > COLLAPSED_FEATURES
  const visible = expanded || !overflowing
    ? features
    : features.slice(0, COLLAPSED_FEATURES)
  const hiddenCount = features.length - COLLAPSED_FEATURES

  return (
    <div className="my-5 flex flex-1 flex-col">
      <ul className="grid gap-2.5 text-sm">
        {visible.map((feature) => (
          <li key={feature.text} className="flex text-foreground">
            {feature.locked ? (
              <Lock className="mr-2.5 mt-0.5 size-3.5 shrink-0 text-faint" aria-label="Not included" />
            ) : (
              <span aria-hidden className="mr-[9px] flex-none font-extrabold">✓</span>
            )}
            <span className={feature.locked ? "text-faint" : undefined}>{feature.text}</span>
          </li>
        ))}
      </ul>
      {overflowing && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 inline-flex min-h-8 items-center gap-1 self-start text-[13px] font-semibold text-foreground underline underline-offset-[3px]"
          aria-expanded={expanded}
        >
          {expanded ? (
            <>
              Show less
              <ChevronUp className="size-3.5" />
            </>
          ) : (
            <>
              Show {hiddenCount} more
              <ChevronDown className="size-3.5" />
            </>
          )}
        </button>
      )}
    </div>
  )
}

function PricingCta({
  tier,
  interval,
  viewer,
}: {
  tier: (typeof TIERS)[number]
  interval: BillingInterval
  viewer: Viewer
}) {
  // Pro already: no checkout, just a way to manage the plan.
  if (tier.id === "pro" && viewer === "pro") {
    return (
      <Button asChild size="xl" variant="outline" className="mt-auto w-full">
        <Link href="/account">Your plan · Manage</Link>
      </Button>
    )
  }
  // Free tier — direct nav to analyse
  if (tier.id === "free") {
    return (
      <Button asChild size="xl" className="mt-auto w-full">
        <Link href={tier.href ?? "/analyse"}>{tier.cta}</Link>
      </Button>
    )
  }

  // Enterprise — mailto: contact (no Stripe)
  if (tier.id === "enterprise") {
    return (
      <Button asChild size="xl" className="mt-auto w-full">
        <a
          href={`mailto:contact@metalyzi.co.uk?subject=${encodeURIComponent("Enterprise Enquiry — Metalyzi")}`}
        >
          {tier.cta}
        </a>
      </Button>
    )
  }

  // Stripe-backed tiers
  const priceId =
    tier.id === "pay_per_analysis"
      ? process.env.NEXT_PUBLIC_STRIPE_PRICE_PAY_PER_DEAL
      : tier.id === "pro"
        ? process.env.NEXT_PUBLIC_STRIPE_PRICE_PRO
        : ""

  return (
    <Button
      size="xl"
      className="mt-auto w-full"
      onClick={() => {
        if (!priceId) {
          console.warn(
            `[Stripe] Price ID not configured for "${tier.id}". ` +
              `Set NEXT_PUBLIC_STRIPE_PRICE_${tier.id === "pro" ? "PRO" : "PAY_PER_DEAL"} in env.`
          )
          alert(`Payment for "${tier.name}" is not yet activated.`)
          return
        }
        if (tier.id === "pro") openCheckout("pro", interval)
        else openCheckout("pay_per_analysis")
      }}
    >
      {tier.id === "pro" && viewer === "member" ? "Get Pro" : tier.cta}
    </Button>
  )
}
