"use client"

/**
 * Feature B — Strategy Switch Toggle.
 *
 * A row of strategy pills shown at the top of the results page. Selecting a
 * different strategy opens a mini-form modal that asks ONLY for the fields
 * that strategy genuinely needs (everything else is carried over from the
 * current analysis), then re-runs the analysis under the new strategy.
 *
 * The actual re-analysis lives in the parent (page.tsx owns formData +
 * handleManualSubmit + router); this component just collects inputs and
 * hands back a merged PropertyFormData via `onSwitch`.
 */
import { useEffect, useMemo, useState } from "react"
import { X } from "lucide-react"
import type { InvestmentType, PropertyFormData, BackendResults } from "@/lib/types"
import { formatCurrency } from "@/lib/calculations"

interface FieldDef {
  key: keyof PropertyFormData
  label: string
  prefix?: string
  suffix?: string
  /** Suggested starting value when the field isn't already known. */
  suggest: (d: PropertyFormData, ctx: { avgRent: number | null; avgSold: number | null }) => number | undefined
  /**
   * Rule-of-thumb value offered behind a "Use estimate" button — never
   * pre-filled. Accepting it tags the ARV as `assumed` (P1-11).
   */
  estimate?: { value: (d: PropertyFormData) => number; note: string }
}

type ArvSource = "existing" | "comparables" | "assumed" | "user" | null

const STRATEGY_META: Record<
  InvestmentType,
  { label: string; icon: string; fullName: string }
> = {
  btl: { label: "BTL", icon: "🏠", fullName: "Buy-to-Let" },
  hmo: { label: "HMO", icon: "🏘", fullName: "HMO" },
  brr: { label: "BRR", icon: "🔄", fullName: "BRRRR" },
  flip: { label: "Flip", icon: "🔨", fullName: "Flip" },
  r2sa: { label: "SA", icon: "🌟", fullName: "Serviced Accommodation" },
  development: { label: "Dev", icon: "🏗", fullName: "Development" },
}

const STRATEGY_ORDER: InvestmentType[] = ["btl", "hmo", "brr", "flip", "r2sa", "development"]

// Strategy-specific fields the modal collects. Base property details
// (price, deposit, mortgage, legals…) are always carried over silently.
const STRATEGY_FIELDS: Record<InvestmentType, FieldDef[]> = {
  btl: [
    {
      key: "monthlyRent",
      label: "Monthly Rent",
      prefix: "£",
      suffix: "/mo",
      suggest: (d, c) =>
        d.monthlyRent ||
        (d.roomCount && d.avgRoomRate ? d.roomCount * d.avgRoomRate : undefined) ||
        c.avgRent ||
        Math.round(d.purchasePrice * 0.005),
    },
  ],
  hmo: [
    { key: "roomCount", label: "Number of Rooms", suggest: (d) => d.roomCount || (d.bedrooms >= 5 ? d.bedrooms : d.bedrooms + 1) },
    { key: "avgRoomRate", label: "Rent per Room", prefix: "£", suffix: "/mo", suggest: (d) => d.avgRoomRate || 550 },
    { key: "bills", label: "Bills (Monthly)", prefix: "£", suffix: "/mo", suggest: (d) => d.bills || 300 },
  ],
  brr: [
    {
      key: "arv", label: "After-Repair Value (ARV)", prefix: "£",
      suggest: (d, c) => d.arv || c.avgSold || undefined,
      estimate: { value: (d) => Math.round(d.purchasePrice * 1.3), note: "purchase price + 30%" },
    },
    { key: "refurbishmentBudget", label: "Refurb Budget", prefix: "£", suggest: (d) => d.refurbishmentBudget || Math.round(d.purchasePrice * 0.15) },
    { key: "refinanceLTV", label: "Refinance LTV", suffix: "%", suggest: (d) => d.refinanceLTV || 75 },
  ],
  flip: [
    {
      key: "arv", label: "After-Repair Value (ARV)", prefix: "£",
      suggest: (d, c) => d.arv || c.avgSold || undefined,
      estimate: { value: (d) => Math.round(d.purchasePrice * 1.25), note: "purchase price + 25%" },
    },
    { key: "refurbishmentBudget", label: "Refurb Budget", prefix: "£", suggest: (d) => d.refurbishmentBudget || Math.round(d.purchasePrice * 0.15) },
    { key: "flipAgentFeePercent", label: "Sale Agent Fee", suffix: "%", suggest: (d) => d.flipAgentFeePercent || 1.5 },
  ],
  r2sa: [
    { key: "saNightlyRate", label: "Nightly Rate", prefix: "£", suffix: "/night", suggest: (d) => d.saNightlyRate || 120 },
    { key: "saOccupancyRate", label: "Occupancy", suffix: "%", suggest: (d) => d.saOccupancyRate || 65 },
    { key: "saPlatformFeePercent", label: "Platform Fee", suffix: "%", suggest: (d) => d.saPlatformFeePercent || 15 },
    { key: "saCleaningCostPerStay", label: "Cleaning per Stay", prefix: "£", suggest: (d) => d.saCleaningCostPerStay || 80 },
    { key: "saUtilitiesMonthly", label: "Utilities (Monthly)", prefix: "£", suffix: "/mo", suggest: (d) => d.saUtilitiesMonthly || 200 },
  ],
  development: [], // routed to the full builder — too detailed for a mini-form
}

// Defaults applied on switch so the chosen strategy's engine never sees
// NaN/undefined for fields the mini-form doesn't ask about.
function strategyDefaults(target: InvestmentType, d: PropertyFormData): Partial<PropertyFormData> {
  switch (target) {
    case "hmo":
      return { hmoLicenceCost: d.hmoLicenceCost ?? 1000, insurance: d.insurance || 800 }
    case "brr":
      return {
        bridgingLTV: d.bridgingLTV ?? 70,
        bridgingMonthlyRate: d.bridgingMonthlyRate ?? 0.75,
        bridgingTermMonths: d.bridgingTermMonths ?? 6,
        refinanceRate: d.refinanceRate ?? d.interestRate ?? 5.5,
        refinanceTermYears: d.refinanceTermYears ?? 25,
        refurbContingencyPercent: d.refurbContingencyPercent ?? 10,
        brrrExitStrategy: d.brrrExitStrategy ?? "btl",
      }
    case "flip":
      return {
        flipOwnershipStructure: d.flipOwnershipStructure ?? "individual",
        flipTaxBand: d.flipTaxBand ?? "higher",
        flipTaxTreatment: d.flipTaxTreatment ?? "trading",
        flipSaleMonths: d.flipSaleMonths ?? 3,
        flipHoldingMonths: d.flipHoldingMonths ?? 6,
      }
    case "r2sa":
      return {
        saOwnershipType: d.saOwnershipType ?? "own",
        saManagementFeePercent: d.saManagementFeePercent ?? 20,
        saMaintenancePercent: d.saMaintenancePercent ?? 5,
        saInsuranceAnnual: d.saInsuranceAnnual ?? 800,
        // Leave stays unset unless the user gave one: the engine derives it
        // from occupancy ÷ stay length (lib/saStays.ts).
        saAvgStaysPerMonth: d.saAvgStaysPerMonth,
        saAvgStayLengthNights: d.saAvgStayLengthNights ?? 3,
      }
    default:
      return {}
  }
}

interface StrategySwitcherProps {
  data: PropertyFormData
  backendData?: BackendResults | null
  /** Hand back a fully-merged form ready to re-analyse. */
  onSwitch: (newData: PropertyFormData) => void
  isSwitching?: boolean
  /** Strategy to offer a "← Back to X" breadcrumb for, if any. */
  backStrategy?: InvestmentType | null
  onBack?: () => void
  /** Lets the panel's "Switch →" buttons open this modal externally. */
  externalTarget?: InvestmentType | null
  onExternalTargetHandled?: () => void
}

export function StrategySwitcher({
  data,
  backendData,
  onSwitch,
  isSwitching,
  backStrategy,
  onBack,
  externalTarget,
  onExternalTargetHandled,
}: StrategySwitcherProps) {
  const current = data.investmentType
  const [target, setTarget] = useState<InvestmentType | null>(null)
  const [inputs, setInputs] = useState<Record<string, number>>({})
  const [arvSource, setArvSource] = useState<ArvSource>(null)

  const ctx = useMemo(() => {
    const rents = (backendData?.rent_comparables ?? [])
      .map((r) => r.monthly_rent)
      .filter((n): n is number => !!n)
    const avgRent = rents.length
      ? Math.round(rents.reduce((a, b) => a + b, 0) / rents.length)
      : backendData?.postcode_benchmark?.median_monthly_rent ?? null
    const avgSold =
      backendData?.avg_sold_price ??
      (() => {
        const s = (backendData?.sold_comparables ?? []).map((x) => x.price).filter((n): n is number => !!n)
        return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null
      })()
    return { avgRent, avgSold }
  }, [backendData])

  // Open the modal for a target, seeding suggested values.
  function openModal(next: InvestmentType) {
    if (next === current) return
    const seeded: Record<string, number> = {}
    for (const f of STRATEGY_FIELDS[next]) {
      const v = f.suggest(data, ctx)
      if (typeof v === "number" && !Number.isNaN(v)) seeded[f.key as string] = v
    }
    setInputs(seeded)
    setArvSource(data.arv ? "existing" : seeded.arv ? "comparables" : null)
    setTarget(next)
  }

  // React to the Alternative-panel "Switch →" buttons (external trigger).
  useEffect(() => {
    if (externalTarget && externalTarget !== current) {
      openModal(externalTarget)
      onExternalTargetHandled?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalTarget])

  function closeModal() {
    setTarget(null)
    setInputs({})
    setArvSource(null)
  }

  function submit() {
    if (!target) return
    const merged: PropertyFormData = {
      ...data,
      ...strategyDefaults(target, data),
      ...(inputs as Partial<PropertyFormData>),
      investmentType: target,
    }
    if (target === "brr" || target === "flip") merged.arvBasis = arvBasisFor(arvSource, data)
    closeModal()
    onSwitch(merged)
  }

  const reassurance: Array<[string, string]> = [
    ["Purchase price", formatCurrency(data.purchasePrice || 0)],
    ["Deposit", `${data.depositPercentage ?? 25}%`],
    ["Mortgage rate", `${data.interestRate ?? 5}%`],
    ["Legal fees", formatCurrency(data.legalFees || 0)],
  ]

  return (
    <div id="strategy-switcher" className="flex scroll-mt-20 flex-col gap-2 pt-2 print:hidden">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
      <span className="eyebrow" id="strategy-switcher-label">Strategy</span>

      {/* Pill toggle — horizontal scroll on mobile, wraps on desktop */}
      <div role="group" aria-labelledby="strategy-switcher-label" className="flex gap-1 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {STRATEGY_ORDER.map((s) => {
          const meta = STRATEGY_META[s]
          const isCurrent = s === current
          const isDev = s === "development"
          return (
            <button
              key={s}
              type="button"
              disabled={isDev || isSwitching}
              title={isDev ? "Use the full form for development schemes" : undefined}
              onClick={() => openModal(s)}
              aria-pressed={isCurrent}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors duration-200 ${
                isCurrent
                  ? "bg-primary text-primary-foreground"
                  : isDev
                  ? "cursor-not-allowed text-muted-foreground/50"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {meta.label}
            </button>
          )
        })}
      </div>
      </div>

      <p className="text-[13px] text-muted-foreground">
        Analysing as <span className="font-semibold text-foreground">{STRATEGY_META[current].fullName}</span>.
        {" Pick another to re-analyse this property."}
      </p>

      {/* Back breadcrumb */}
      {backStrategy && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="w-fit text-[13px] font-semibold text-foreground underline underline-offset-[3px]"
        >
          ← Back to {STRATEGY_META[backStrategy].label} analysis
        </button>
      )}

      {/* ── Mini-form modal ── full-screen on mobile, centred on desktop ── */}
      {target && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="flex max-h-[100dvh] w-full flex-col overflow-y-auto rounded-t-[20px] bg-popover p-6 sm:max-h-[90vh] sm:max-w-md sm:rounded-[20px]">
            <div className="mb-3 flex items-start justify-between gap-2">
              <h3 className="font-heading text-xl font-extrabold tracking-[-0.02em] text-foreground">
                Switch to {STRATEGY_META[target].fullName} Analysis
              </h3>
              <button type="button" onClick={closeModal} aria-label="Close" className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-quiet hover:text-foreground">
                <X className="size-5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              We&apos;ve kept your property details. Just fill in the {STRATEGY_META[target].label}-specific info:
            </p>

            {/* Missing fields */}
            <div className="flex flex-col gap-3">
              {STRATEGY_FIELDS[target].map((f) => (
                <label key={f.key as string} className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">{f.label}</span>
                  <div className="flex items-center gap-1 border-b border-input py-2 focus-within:border-foreground">
                    {f.prefix && <span className="text-sm text-muted-foreground">{f.prefix}</span>}
                    <input
                      type="number"
                      inputMode="decimal"
                      value={inputs[f.key as string] ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value
                        setInputs((prev) => {
                          const next = { ...prev }
                          if (raw === "") delete next[f.key as string]
                          else next[f.key as string] = Number(raw)
                          return next
                        })
                        if (f.key === "arv") setArvSource(raw === "" ? null : "user")
                      }}
                      className="w-full bg-transparent text-sm text-foreground outline-none"
                    />
                    {f.suffix && <span className="text-sm text-muted-foreground">{f.suffix}</span>}
                  </div>
                  {f.estimate && inputs[f.key as string] == null && (
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      No value from you or sold comparables.
                      <button
                        type="button"
                        onClick={() => {
                          setInputs((prev) => ({ ...prev, [f.key as string]: f.estimate!.value(data) }))
                          if (f.key === "arv") setArvSource("assumed")
                        }}
                        className="font-semibold text-foreground underline underline-offset-[3px]"
                      >
                        Use estimate ({f.estimate.note})
                      </button>
                    </span>
                  )}
                  {f.key === "arv" && arvSource === "assumed" && (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      Assumption — results will be flagged until you add comparables.
                    </span>
                  )}
                  {f.key === "arv" && arvSource === "comparables" && (
                    <span className="text-xs text-muted-foreground">Average of sold comparables</span>
                  )}
                </label>
              ))}
            </div>

            {/* Reassurance — carried-over base data */}
            <div className="mt-5 border-t border-border pt-3">
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Everything else carried over:</p>
              <ul className="flex flex-col gap-1">
                {reassurance.map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">✓ {k}</span>
                    <span className="font-medium text-foreground">{v}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={submit}
                disabled={isSwitching}
                className="min-h-12 flex-1 rounded-full bg-cta px-[22px] text-sm font-bold text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-60"
              >
                Analyse as {STRATEGY_META[target].label} →
              </button>
              <button
                type="button"
                onClick={closeModal}
                className="min-h-12 rounded-full bg-quiet px-[22px] text-sm font-semibold text-foreground transition-colors hover:bg-quiet-hover"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * ARV basis to store after a switch (P1-11). An ARV the user kept or typed
 * keeps / becomes their own basis; an accepted rule-of-thumb or an empty
 * field is "assumed" — never silently presented as evidence.
 */
export function arvBasisFor(
  source: ArvSource,
  data: Pick<PropertyFormData, "arvBasis">,
): NonNullable<PropertyFormData["arvBasis"]> {
  switch (source) {
    case "existing":
      return data.arvBasis ?? "manual"
    case "comparables":
      return "comparables"
    case "user":
      return "manual"
    default:
      return "assumed"
  }
}
