/**
 * Deal review — the AI write-up.
 *
 * The model gets the deal's figures and the code checks (lib/deal-review/
 * checks.ts) and writes a verdict, what to double-check, the risks and a
 * short written proposal for the user. It does no maths: every £ and %
 * it writes must already be in the facts it was given, or the reply is
 * rejected (figuresNotInFacts).
 *
 * Pure module: no React, no browser or server APIs.
 */

import { formatCurrency } from "@/lib/calculations"
import { areaFrom } from "@/lib/resultSummary"
import type { CalculationResults, PropertyFormData } from "@/lib/types"
import { GROUP_LABELS, REVIEW_TARGETS, type DealReview } from "./checks"

export interface ReviewWriteUp {
  verdict: string
  doubleCheck: string[]
  risks: string[]
  proposal: {
    deal: string
    numbers: string
    whyItWorks: string
    evidence: string
    risks: string
    nextSteps: string
  }
}

export const PROPOSAL_HEADINGS: { key: keyof ReviewWriteUp["proposal"]; title: string }[] = [
  { key: "deal", title: "The deal" },
  { key: "numbers", title: "The numbers" },
  { key: "whyItWorks", title: "Why it works" },
  { key: "evidence", title: "Evidence" },
  { key: "risks", title: "Risks and how to handle them" },
  { key: "nextSteps", title: "Next steps" },
]

const STRATEGY_NAME: Record<PropertyFormData["investmentType"], string> = {
  btl: "Buy-to-let",
  hmo: "HMO (let room by room)",
  brr: "BRRRR (buy, refurbish, refinance, rent)",
  flip: "Flip (buy, improve, sell)",
  r2sa: "Serviced accommodation",
  development: "Development",
}

const gbp = (n: number) => {
  const r = Math.round(n)
  return r < 0 ? `−${formatCurrency(Math.abs(r))}` : formatCurrency(r)
}
const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`

/** The deal's key figures as labelled lines, strategy by strategy. */
export function keyFigures(data: PropertyFormData, r: CalculationResults): string[] {
  const lines: string[] = []
  const add = (label: string, v: string | null | undefined) => {
    if (v) lines.push(`${label}: ${v}`)
  }
  const s = data.investmentType
  if (data.purchasePrice > 0) add("Purchase price", gbp(data.purchasePrice))
  if (r.sdltAmount > 0) add(r.sdltTaxName ?? "SDLT", gbp(r.sdltAmount))
  // Fees are part of the total below; without them the parts don't add up.
  if (data.legalFees > 0) add("Legal fees", gbp(data.legalFees))
  if (data.surveyCosts > 0) add("Survey costs", gbp(data.surveyCosts))
  if (r.totalPurchaseCost > 0) add("Total acquisition cost", gbp(r.totalPurchaseCost))
  if (data.refurbishmentBudget > 0) add("Refurbishment", gbp(data.refurbishmentBudget))
  if (r.totalCapitalRequired) add(s === "brr" ? "Money left in after refinance" : "Money invested", gbp(r.totalCapitalRequired))
  if (r.mortgageAmount > 0) add("Loan", gbp(r.mortgageAmount))
  if (r.monthlyMortgagePayment > 0) add("Monthly mortgage", gbp(r.monthlyMortgagePayment))
  if (data.interestRate > 0 && r.mortgageAmount > 0) add("Interest rate", `${data.interestRate}%`)

  if (s === "btl" || s === "hmo" || s === "brr") {
    if (s === "hmo") {
      add("Rooms", String(r.hmoTotalRooms ?? data.roomCount ?? 0))
      add("Rent per room", gbp(r.hmoAvgRoomRate ?? data.avgRoomRate ?? 0))
    }
    add("Monthly rent", gbp(s === "hmo" && r.hmoContractRentMonthly ? r.hmoContractRentMonthly : data.monthlyRent))
    add("Gross yield", pct(r.grossYield))
  }
  if (s !== "flip" && s !== "development") {
    add("Monthly income", gbp(r.monthlyIncome))
    add("Monthly costs including mortgage", gbp(r.monthlyExpenses))
    add("Monthly cash flow", gbp(r.monthlyCashFlow))
    add("Annual cash flow", gbp(r.annualCashFlow))
    add("Cash-on-cash return", pct(r.cashOnCashReturn))
  }
  if (s === "r2sa") {
    if (data.saNightlyRate) add("Nightly rate", gbp(data.saNightlyRate))
    if (data.saOccupancyRate) add("Occupancy", `${data.saOccupancyRate}%`)
    if (data.saMonthlyLease) add("Rent to landlord", gbp(data.saMonthlyLease))
  }
  if (s === "brr") {
    if (data.arv) add("End value (GDV)", gbp(data.arv))
    if (r.refinancedMortgageAmount) add("Refinance loan", gbp(r.refinancedMortgageAmount))
    if (r.brrrrCapitalReturned !== undefined) add("Money back at refinance", gbp(r.brrrrCapitalReturned))
  }
  if (s === "flip") {
    if (data.arv) add("Sale price (GDV)", gbp(data.arv))
    if (r.flipPreTaxProfit !== undefined) add("Profit before tax", gbp(r.flipPreTaxProfit))
    if (r.flipPostTaxProfit !== undefined) add("Profit after tax", gbp(r.flipPostTaxProfit))
    if (r.flipROI !== undefined) add("Return before tax", pct(r.flipROI))
    if (r.flipHoldingMonths) add("Months held", String(r.flipHoldingMonths))
  }
  if (s === "development" && r.development) {
    add("GDV", gbp(r.development.totalGDV))
    add("Profit on GDV", pct(r.development.profitOnGDV))
    add("Profit on cost", pct(r.development.profitOnCost))
  }
  const y5 = r.fiveYearProjection[r.fiveYearProjection.length - 1]
  if (y5 && s !== "flip" && s !== "development") {
    add("Value after 5 years at the assumed growth", gbp(y5.propertyValue))
  }
  return lines
}

/** Everything the model may quote, as one block of text. */
export function buildFacts(data: PropertyFormData, results: CalculationResults, review: DealReview): string {
  const area = areaFrom(data)
  const checks = review.items
    .filter((i) => i.status !== "check")
    .map((i) => `- [${i.status.toUpperCase()}] ${GROUP_LABELS[i.group]}: ${i.label}. ${i.detail}`)
  const youCheck = review.items.filter((i) => i.status === "check").map((i) => `- ${i.label}`)
  return [
    `Strategy: ${STRATEGY_NAME[data.investmentType]}`,
    `Property: ${data.bedrooms > 0 ? `${data.bedrooms}-bed ` : ""}${data.propertyTypeDetail ?? data.propertyType}${area ? ` in ${area}` : ""}${data.postcode ? `, ${data.postcode}` : ""}`,
    `Targets: return on money invested ${REVIEW_TARGETS.roiPct}%, bought ${REVIEW_TARGETS.belowMarketPct}% below market value, rent flagged at ${REVIEW_TARGETS.rentAboveMedianPct}% above the local median.`,
    "",
    "KEY FIGURES",
    ...keyFigures(data, results),
    "",
    "CHECKS (done in code)",
    ...checks,
    "",
    "THE USER STILL NEEDS TO CHECK",
    ...youCheck,
  ].join("\n")
}

export const REVIEW_SYSTEM_PROMPT = `You review UK property investment deals for the person who ran the analysis on Metalyzi.

You are given the deal's key figures and the results of checks that were already done in code. Your job is to explain them clearly and write a short case for the deal. You do not do any maths.

Rules:
- Use only the figures you are given. Every £ amount and percentage you write must appear in the facts exactly as written there. Never work out a new figure, never round differently, never estimate.
- Write £ amounts in full with commas, like £185,000. No "k" or "m".
- If a check is FAIL, MISSING or ASSUMED, say so plainly. Never call a deal good if a target check failed.
- Risks must come from the checks or the figures. Don't add general risks that aren't in the facts.
- Plain UK English. No hype, no exclamation marks, no "great opportunity" language. Short sentences.
- This is information, not financial advice. Don't tell the person to buy.
- Write for the person themselves ("you"). Don't name any company or brand.

Reply with JSON only, no other text, in this shape:
{
  "verdict": "one sentence: does the deal meet the targets, and the main reason",
  "doubleCheck": ["up to 5 short items, each tied to a check or a figure"],
  "risks": ["up to 4 short items"],
  "proposal": {
    "deal": "1-2 sentences: the property, price and strategy",
    "numbers": "2-4 sentences with the key figures",
    "whyItWorks": "1-3 sentences, only from checks that passed; if little passed, say what would need to change",
    "evidence": "1-2 sentences on what the figures rest on and what is missing",
    "risks": "1-3 sentences on the risks and how to handle them",
    "nextSteps": "1-3 sentences, from the list the user still needs to check"
  }
}`

// ── Figure guard ─────────────────────────────────────────────────────────

const toNum = (s: string) => Number.parseFloat(s.replace(/,/g, ""))

/** Every number that appears anywhere in the facts. */
function factNumbers(facts: string): number[] {
  return (facts.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(toNum).filter(Number.isFinite)
}

/** £ amounts and percentages in the reply that aren't in the facts. */
export function figuresNotInFacts(reply: string, facts: string): string[] {
  const allowed = factNumbers(facts)
  const ok = (n: number) => allowed.some((a) => a === n || Math.abs(a - n) < 1e-9)
  const bad: string[] = []
  for (const m of reply.matchAll(/£\s?(\d[\d,]*(?:\.\d+)?)\s*([kKmM](?![a-z]))?/g)) {
    if (m[2] || !ok(toNum(m[1]))) bad.push(m[0].trim())
  }
  for (const m of reply.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?%/g)) {
    if (!ok(toNum(m[1]))) bad.push(m[0].trim())
  }
  return [...new Set(bad)]
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const list = (v: unknown, n: number) =>
  Array.isArray(v) ? v.map((x) => str(x, 300)).filter(Boolean).slice(0, n) : []

/** Parses the model's JSON; null when it isn't usable. */
export function parseWriteUp(raw: string): ReviewWriteUp | null {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "")
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  let j: Record<string, unknown>
  try {
    j = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  const p = (j.proposal ?? {}) as Record<string, unknown>
  const out: ReviewWriteUp = {
    verdict: str(j.verdict, 400),
    doubleCheck: list(j.doubleCheck, 5),
    risks: list(j.risks, 4),
    proposal: {
      deal: str(p.deal, 600),
      numbers: str(p.numbers, 900),
      whyItWorks: str(p.whyItWorks, 700),
      evidence: str(p.evidence, 600),
      risks: str(p.risks, 700),
      nextSteps: str(p.nextSteps, 600),
    },
  }
  if (!out.verdict || !out.proposal.deal || !out.proposal.numbers) return null
  return out
}

/** All the text the user will see, for the figure guard. */
export function writeUpText(w: ReviewWriteUp): string {
  return [w.verdict, ...w.doubleCheck, ...w.risks, ...Object.values(w.proposal)].join("\n")
}

/** The proposal as plain text, for Copy. */
export function proposalPlainText(w: ReviewWriteUp): string {
  return PROPOSAL_HEADINGS.filter((h) => w.proposal[h.key])
    .map((h) => `${h.title}\n${w.proposal[h.key]}`)
    .join("\n\n")
}
