"use client"

import { useState } from "react"
import { ExternalLink, Receipt } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { PostTaxResult, PostTaxYear } from "@/lib/postTax"
import { taxYearFor } from "@/lib/postTax"

const gbp = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`
const pct = (r: number | null) => (r == null ? "—" : `${Math.round(r * 100)}%`)
const BAND_LABEL = { basic: "basic-rate", higher: "higher-rate", additional: "additional-rate" } as const

/**
 * Post-tax view (P3-04): Pre-tax / Post-tax toggle over annual cash flow,
 * with the Section 24 or corporation tax workings for the chosen tax year.
 * Estimate only, not tax advice.
 */
export function PostTaxCard({ postTax, today }: { postTax?: PostTaxResult; today?: string }) {
  const current = taxYearFor(today ?? new Date().toISOString().slice(0, 10)).tax_year
  const [mode, setMode] = useState<"pre" | "post">("post")
  const [yearKey, setYearKey] = useState<string>(current)
  if (!postTax || postTax.years.length === 0) return null
  const y: PostTaxYear = postTax.years.find((x) => x.taxYear === yearKey) ?? postTax.years[0]
  const personal = y.ownership === "personal"
  const shown = mode === "pre" ? y.preTaxCashFlow : y.postTaxCashFlow

  const rows: Array<[string, string]> = personal
    ? [
        ["Taxable profit (interest not deducted)", gbp(y.taxableProfit)],
        [`Tax at ${pct(y.bandRate)} (${BAND_LABEL[y.band!]})`, gbp(y.grossTax)],
        [`Finance cost credit (${pct(y.reliefRate)} of interest)`, `−${gbp(y.financeCostCredit)}`],
        ["Income tax due", gbp(y.taxDue)],
      ]
    : [
        ["Company profit (after interest)", gbp(y.taxableProfit)],
        ["Corporation tax", gbp(y.taxDue)],
      ]

  return (
    <Card data-testid="post-tax">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Receipt className="size-4 text-muted-foreground" aria-hidden />
          Tax view
          <span className="ml-auto flex items-center gap-2">
            <select
              aria-label="Tax year"
              value={y.taxYear}
              onChange={(e) => setYearKey(e.target.value)}
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-normal text-foreground"
            >
              {postTax.years.map((x) => (
                <option key={x.taxYear} value={x.taxYear}>
                  {x.taxYear.replace("-", "/")}
                </option>
              ))}
            </select>
            <span className="flex rounded-lg border border-border/50 bg-muted/30 p-0.5" role="group" aria-label="Pre-tax or post-tax">
              {(
                [
                  ["pre", "Pre-tax"],
                  ["post", "Post-tax"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={mode === k}
                  onClick={() => setMode(k)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    mode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </span>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        <div className="flex items-baseline justify-between gap-3 pb-1">
          <span className="text-muted-foreground">
            {mode === "pre" ? "Annual cash flow before tax" : personal ? "Annual cash flow after income tax" : "Cash retained in the company after tax"}
          </span>
          <span className={`text-xl font-semibold tabular-nums ${shown >= 0 ? "text-success" : "text-destructive"}`}>
            {gbp(shown)}
            <span className="ml-1 text-xs font-normal text-muted-foreground">({gbp(shown / 12)}/mo)</span>
          </span>
        </div>
        {mode === "post" &&
          rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 border-b border-border/30 py-1.5 last:border-0">
              <span className="text-muted-foreground">{k}</span>
              <span className="font-medium tabular-nums text-foreground">{v}</span>
            </div>
          ))}
        <p className="mt-2 text-xs text-muted-foreground">
          Estimate, not tax advice.{" "}
          {personal
            ? `Your chosen band is applied to all the profit, and the credit is on the lower of interest and profit. Other income and allowances aren't included. From 6 April 2027 property income is taxed at 22/42/47% and the credit rises to 22% (England, Wales and NI; Scottish rates differ).`
            : "Corporation tax with marginal relief, assuming no associated companies. Tax on taking money out (dividends or salary) isn't included."}{" "}
          {y.sources.map((s, i) => (
            <a key={s} href={s} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
              gov.uk{y.sources.length > 1 ? ` (${i + 1})` : ""}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          )).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " · ", el] : [el]), [])}
        </p>
      </CardContent>
    </Card>
  )
}
