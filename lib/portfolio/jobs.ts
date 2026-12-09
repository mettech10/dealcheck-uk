/**
 * Daily portfolio job (P3-10): mortgage-fix reminders and opt-in HPI value
 * updates. Side effects are injected so tests run on fakes.
 */

import { financeOf, portfolioSnapshot } from "@/lib/portfolio-metrics"
import { dueFixReminders, type FixReminder, type FixReminderState } from "./reminders"
import { planHpiUpdate, UKHPI_SOURCE, type HpiProvider, type HpiState } from "./hpi"

export type PortfolioRow = FixReminderState &
  HpiState & {
    postcode?: string | null
    purchase_price: number | string
    outstanding_mortgage?: number | string | null
    monthly_rent: number | string
    monthly_mortgage?: number | string | null
    monthly_expenses?: number | string | null
  }

export interface PortfolioJobStore {
  /** Rows with a fix end date set. */
  listFixRows(): Promise<PortfolioRow[]>
  /** Rows with auto_value_update on. */
  listAutoValueRows(): Promise<PortfolioRow[]>
  update(id: string, patch: Record<string, unknown>): Promise<void>
  getUserEmail(userId: string): Promise<string | null>
}

export interface PortfolioJobDeps {
  store: PortfolioJobStore
  hpi: HpiProvider
  sendEmail: (to: string, subject: string, html: string) => Promise<boolean>
  siteUrl: string
  now?: () => Date
  dryRun?: boolean
}

export interface PortfolioJobSummary {
  fixReminders: { users: number; properties: number; sent: number; failed: number }
  hpi: { checked: number; baselined: number; updated: number; skipped: number }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

export function renderFixReminderEmail(items: FixReminder[], siteUrl: string): { subject: string; html: string } {
  const subject =
    items.length === 1
      ? `Your mortgage fix on ${items[0].label} ends ${longDate(items[0].fixEnd)}`
      : `${items.length} mortgage fixes end in the next 6 months`
  const rows = items
    .map(
      (i) => `<tr><td style="padding:8px 0;color:#ffffff;font-size:14px;">${esc(i.label)}</td>
<td style="padding:8px 0;color:#fbbf24;font-size:13px;text-align:right;">Ends ${longDate(i.fixEnd)}${i.monthsLeft > 0 ? ` (${i.monthsLeft} month${i.monthsLeft === 1 ? "" : "s"})` : ""}</td></tr>`,
    )
    .join("")
  const html = `<h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#ffffff;text-align:center;">Time to review your mortgage</h1>
<p style="margin:0 0 24px;font-size:15px;color:#9ca3af;line-height:1.7;text-align:center;">When a fixed rate ends, the loan usually moves to the lender's standard variable rate. Lenders typically let you secure a new product up to six months ahead.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">${rows}</table>
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<a href="${esc(siteUrl)}/tools/portfolio" style="display:inline-block;background:#ffffff;color:#0f0f0f;font-size:15px;font-weight:700;padding:14px 36px;border-radius:8px;text-decoration:none;">Open your portfolio</a>
</td></tr></table>
<p style="margin:24px 0 0;font-size:12px;color:#4b5563;line-height:1.6;text-align:center;">You get this once per fix end date you entered. Change or clear the date in your portfolio to stop it.</p>`
  return { subject, html }
}

export async function runPortfolioJobs(deps: PortfolioJobDeps): Promise<PortfolioJobSummary> {
  const now = (deps.now ?? (() => new Date()))()
  const nowIso = now.toISOString()
  const summary: PortfolioJobSummary = {
    fixReminders: { users: 0, properties: 0, sent: 0, failed: 0 },
    hpi: { checked: 0, baselined: 0, updated: 0, skipped: 0 },
  }

  // ── Fix expiry reminders ──────────────────────────────────────────
  const due = dueFixReminders(await deps.store.listFixRows(), now)
  summary.fixReminders.users = due.size
  for (const [userId, items] of due) {
    summary.fixReminders.properties += items.length
    if (deps.dryRun) continue
    const email = await deps.store.getUserEmail(userId)
    if (!email) { summary.fixReminders.failed++; continue }
    const { subject, html } = renderFixReminderEmail(items, deps.siteUrl)
    const ok = await deps.sendEmail(email, subject, html)
    if (!ok) { summary.fixReminders.failed++; continue } // not marked → retried tomorrow
    for (const i of items) await deps.store.update(i.propertyId, { fix_reminder_sent_for: i.fixEnd })
    summary.fixReminders.sent++
  }

  // ── HPI value updates (opt-in) ────────────────────────────────────
  for (const row of await deps.store.listAutoValueRows()) {
    summary.hpi.checked++
    const region = row.postcode ? await deps.hpi.regionFor(row.postcode) : null
    const latest = region ? await deps.hpi.latest(region) : null
    const plan = planHpiUpdate(row, latest, region, nowIso)
    if (plan.kind === "none") { summary.hpi.skipped++; continue }
    if (plan.kind === "baseline") {
      summary.hpi.baselined++
      if (!deps.dryRun) await deps.store.update(row.id, plan.patch)
      continue
    }
    summary.hpi.updated++
    if (deps.dryRun) continue
    // Only the value changes; derived columns are recomputed from the inputs.
    const finance = financeOf({ ...row, current_value: plan.to })
    await deps.store.update(row.id, { ...plan.patch, ...portfolioSnapshot(finance) })
  }
  return summary
}

export { UKHPI_SOURCE }
