/**
 * Saved-search email alerts for Deal Discovery (P3-09).
 *
 * A saved search is a recurring discovery_searches row with alerts on. The
 * daily dispatcher re-runs due searches (DiscoveryAgent.execute), then calls
 * runSavedSearchAlerts, which, for each alert:
 *   1. skips it if unsubscribed, rate-limited or over the user's tier limit
 *   2. matches the search's current results against the user's thresholds
 *      (gross yield ≥ X, score ≥ Y)
 *   3. drops listings already handled for this search (emailed or baseline)
 *   4. sends ONE email listing the new matches (capped; overflow waits for
 *      the next run), records them as sent, and emits `search.matched`
 *
 * A listing is recorded only after the mail provider accepts the email, so
 * each new matching listing appears in exactly one email. Everything with
 * side effects (store, mail, events, clock) is injected, so the module has
 * no Supabase or Brevo imports and the tests run against fakes.
 */

import { createHmac, timingSafeEqual } from "crypto"
import type { EventSink } from "@/lib/events"
import {
  DEFAULT_ALERT_MIN_SCORE,
  describeCriteria,
  effectiveCriteria,
  type AlertCriteria,
} from "./alertCriteria"

export { DEFAULT_ALERT_MIN_SCORE, describeCriteria, effectiveCriteria, type AlertCriteria }

// ── Config ────────────────────────────────────────────────────────────────

/** Minimum gap between two alert emails for the same saved search. */
export const ALERT_MIN_INTERVAL_HOURS = 20
/** Most alert emails one user receives per dispatch run (runs are daily). */
export const ALERT_MAX_EMAILS_PER_USER_PER_RUN = 3
/** Listings per email; the rest stay unsent and go in the next one. */
export const ALERT_MAX_LISTINGS_PER_EMAIL = 10

// ── Types ─────────────────────────────────────────────────────────────────

/** A saved search with alerts, as the store returns it. */
export interface SavedSearchAlert {
  searchId: string
  userId: string
  searchName: string | null
  createdAt: string
  criteria: AlertCriteria
  alertsEnabled: boolean
  unsubscribedAt: string | null
  lastSentAt: string | null
  /** Null until the results present when alerts were switched on are marked as seen. */
  baselineAt: string | null
}

/** The fields of a discovery_results row the matcher reads. */
export interface DiscoveryResultRow {
  listing_url: string
  property_id?: string | null
  address?: string | null
  postcode?: string | null
  price?: number | string | null
  bedrooms?: number | null
  passed_tier1?: boolean | null
  dismissed_by_user?: boolean | null
  status?: string | null
  best_strategy?: string | null
  best_score?: number | null
  tier1_signals?: { estimatedGrossYield?: number | null } | null
  full_analysis?: Record<string, { summary?: { grossYield?: number | null } }> | null
}

export interface AlertMatch {
  key: string
  address: string
  postcode: string | null
  price: number | null
  strategy: string | null
  score: number | null
  grossYield: number | null
  /** Where the yield came from: the full analysis, or the Tier 1 area estimate. */
  yieldBasis: "analysis" | "estimate" | null
  listingUrl: string
}

export interface AlertStore {
  listAlerts(): Promise<SavedSearchAlert[]>
  getResults(searchId: string): Promise<DiscoveryResultRow[]>
  /** Keys already emailed or baselined for this search. */
  getHandledKeys(searchId: string): Promise<Set<string>>
  recordHandled(searchId: string, keys: string[], kind: "email" | "baseline", at: string): Promise<void>
  markSent(searchId: string, at: string): Promise<void>
  markBaselined(searchId: string, at: string): Promise<void>
  getUserEmail(userId: string): Promise<string | null>
  getUserTier(userId: string): Promise<string>
}

export type AlertMailer = (
  to: string,
  subject: string,
  html: string,
  opts: { headers: Record<string, string> },
) => Promise<boolean>

export interface AlertDispatchDeps {
  store: AlertStore
  sendEmail: AlertMailer
  events: EventSink
  tierLimit: (tier: string) => number
  /** HMAC secret for unsubscribe links. No secret → nothing is sent. */
  unsubscribeSecret: string
  siteUrl: string
  now?: () => Date
  dryRun?: boolean
}

export interface AlertDispatchSummary {
  ok: boolean
  error?: string
  alerts: number
  emailsSent: number
  listingsAlerted: number
  baselined: number
  skipped: {
    unsubscribed: number
    disabled: number
    rateLimited: number
    overTierLimit: number
    userCap: number
    noEmail: number
    noNewMatches: number
    sendFailed: number
  }
}

// ── Pure helpers ──────────────────────────────────────────────────────────

const toNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Dedupe key: the canonical property when known, else the listing URL without query/hash. */
export function listingKey(row: Pick<DiscoveryResultRow, "listing_url" | "property_id">): string {
  if (row.property_id) return `p:${row.property_id}`
  const url = String(row.listing_url ?? "").trim()
  return `u:${url.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase()}`
}

/** Gross yield for matching: the analysed figure for the best strategy, else the Tier 1 estimate. */
export function grossYieldOf(row: DiscoveryResultRow): { value: number | null; basis: AlertMatch["yieldBasis"] } {
  const analysed = row.best_strategy ? toNum(row.full_analysis?.[row.best_strategy]?.summary?.grossYield) : null
  if (analysed !== null) return { value: analysed, basis: "analysis" }
  const est = toNum(row.tier1_signals?.estimatedGrossYield)
  return est !== null ? { value: est, basis: "estimate" } : { value: null, basis: null }
}

/**
 * Does this result pass the alert? Dismissed and Tier 1 failures never do.
 * A score floor needs a scored (analysed) listing; a yield floor needs a
 * yield. Missing data never counts as a pass.
 */
export function matchesAlert(row: DiscoveryResultRow, criteria: AlertCriteria): boolean {
  if (row.dismissed_by_user) return false
  if (row.passed_tier1 === false) return false
  const { minGrossYield, minScore } = effectiveCriteria(criteria)
  if (minScore !== null) {
    const score = toNum(row.best_score)
    if (score === null || score < minScore) return false
  }
  if (minGrossYield !== null) {
    const y = grossYieldOf(row).value
    if (y === null || y < minGrossYield) return false
  }
  return true
}

/** New matches for one alert, best first, deduped by key against handled and within the batch. */
export function selectNewMatches(
  rows: DiscoveryResultRow[],
  criteria: AlertCriteria,
  handled: Set<string>,
): AlertMatch[] {
  const seen = new Set<string>()
  const out: AlertMatch[] = []
  for (const row of rows) {
    if (!matchesAlert(row, criteria)) continue
    const key = listingKey(row)
    if (handled.has(key) || seen.has(key)) continue
    seen.add(key)
    const y = grossYieldOf(row)
    out.push({
      key,
      address: String(row.address ?? "Listing"),
      postcode: row.postcode ?? null,
      price: toNum(row.price),
      strategy: row.best_strategy ?? null,
      score: toNum(row.best_score),
      grossYield: y.value,
      yieldBasis: y.basis,
      listingUrl: row.listing_url,
    })
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.grossYield ?? -1) - (a.grossYield ?? -1))
}

/** True when the last email for this search was less than ALERT_MIN_INTERVAL_HOURS ago. */
export function isRateLimited(lastSentAt: string | null, now: Date): boolean {
  if (!lastSentAt) return false
  const t = new Date(lastSentAt).getTime()
  if (!Number.isFinite(t)) return false
  return now.getTime() - t < ALERT_MIN_INTERVAL_HOURS * 3_600_000
}

// ── Unsubscribe tokens ────────────────────────────────────────────────────

const sign = (searchId: string, secret: string) =>
  createHmac("sha256", secret).update(`discovery-alert-unsubscribe:${searchId}`).digest("base64url")

export function unsubscribeToken(searchId: string, secret: string): string {
  if (!secret) throw new Error("unsubscribe secret not configured")
  return `${searchId}.${sign(searchId, secret)}`
}

/** Returns the search id when the token is genuine, else null. */
export function verifyUnsubscribeToken(token: string | null | undefined, secret: string): string | null {
  if (!token || !secret) return null
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const searchId = token.slice(0, dot)
  const given = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(searchId, secret))
  if (given.length !== expected.length) return null
  return timingSafeEqual(given, expected) ? searchId : null
}

/** Secret for unsubscribe links: a dedicated one, else the cron secret. */
export function alertUnsubscribeSecret(env: Record<string, string | undefined> = process.env): string {
  return (env.ALERT_UNSUBSCRIBE_SECRET || env.CRON_SECRET || "").trim()
}

// ── Email ─────────────────────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const gbp = (n: number | null) => (n === null ? "" : `£${Math.round(n).toLocaleString("en-GB")}`)

export function renderAlertEmail(
  alert: SavedSearchAlert,
  matches: AlertMatch[],
  links: { siteUrl: string; unsubscribeUrl: string },
): { subject: string; html: string } {
  const n = matches.length
  const name = alert.searchName ? ` — ${alert.searchName}` : ""
  const subject = `${n} new matching listing${n === 1 ? "" : "s"}${name}`
  const rows = matches
    .map((m) => {
      const bits = [
        m.strategy && m.score !== null ? `${esc(m.strategy)} · ${m.score}/100` : null,
        m.grossYield !== null ? `${m.grossYield.toFixed(1)}% gross${m.yieldBasis === "estimate" ? " (area estimate)" : ""}` : null,
        m.price !== null ? gbp(m.price) : null,
      ].filter(Boolean)
      return `<tr><td style="padding:8px 0;font-size:14px;"><a href="${esc(m.listingUrl)}" style="color:#ffffff;">${esc(m.address)}</a></td>
<td style="padding:8px 0;color:#2dd4bf;font-size:13px;text-align:right;">${bits.join(" · ")}</td></tr>`
    })
    .join("")
  const html = `<h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:#ffffff;text-align:center;">${n} new listing${n === 1 ? "" : "s"} match your saved search${esc(name)}</h1>
<p style="margin:0 0 24px;font-size:15px;color:#9ca3af;line-height:1.7;text-align:center;">Your alert: ${esc(describeCriteria(alert.criteria))}. Each listing is only emailed once.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">${rows}</table>
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<a href="${esc(links.siteUrl)}/discovery" style="display:inline-block;background:#ffffff;color:#0f0f0f;font-size:15px;font-weight:700;padding:14px 36px;border-radius:8px;text-decoration:none;">Open Discovery</a>
</td></tr></table>
<p style="margin:24px 0 0;font-size:12px;color:#4b5563;line-height:1.6;text-align:center;">Scores and yields are automated estimates from area data and platform defaults. Check the numbers against your own assumptions before offering.</p>
<p style="margin:12px 0 0;font-size:12px;color:#4b5563;text-align:center;"><a href="${esc(links.unsubscribeUrl)}" style="color:#9ca3af;">Unsubscribe from this alert</a></p>`
  return { subject, html }
}

// ── Dispatcher ────────────────────────────────────────────────────────────

export async function runSavedSearchAlerts(deps: AlertDispatchDeps): Promise<AlertDispatchSummary> {
  const now = (deps.now ?? (() => new Date()))()
  const nowIso = now.toISOString()
  const summary: AlertDispatchSummary = {
    ok: true,
    alerts: 0,
    emailsSent: 0,
    listingsAlerted: 0,
    baselined: 0,
    skipped: {
      unsubscribed: 0, disabled: 0, rateLimited: 0, overTierLimit: 0,
      userCap: 0, noEmail: 0, noNewMatches: 0, sendFailed: 0,
    },
  }
  if (!deps.unsubscribeSecret) {
    // Never send an alert without a working unsubscribe link.
    return { ...summary, ok: false, error: "unsubscribe secret not configured (ALERT_UNSUBSCRIBE_SECRET or CRON_SECRET)" }
  }

  const alerts = await deps.store.listAlerts()
  summary.alerts = alerts.length

  // Group by user, oldest first, so tier limits keep the earliest alerts.
  const byUser = new Map<string, SavedSearchAlert[]>()
  for (const a of [...alerts].sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
    const list = byUser.get(a.userId) ?? []
    list.push(a)
    byUser.set(a.userId, list)
  }

  for (const [userId, userAlerts] of byUser) {
    const live = userAlerts.filter((a) => {
      if (a.unsubscribedAt) { summary.skipped.unsubscribed++; return false }
      if (!a.alertsEnabled) { summary.skipped.disabled++; return false }
      return true
    })
    if (!live.length) continue

    const limit = deps.tierLimit(await deps.store.getUserTier(userId))
    summary.skipped.overTierLimit += Math.max(0, live.length - limit)
    const allowed = live.slice(0, Math.max(0, limit))

    let email: string | null | undefined
    let sentForUser = 0
    for (const alert of allowed) {
      const handled = await deps.store.getHandledKeys(alert.searchId)
      const rows = await deps.store.getResults(alert.searchId)
      const matches = selectNewMatches(rows, alert.criteria, handled)

      // First pass after alerts are switched on: whatever is already there was
      // shown in the app, so mark it seen rather than emailing it as "new".
      if (!alert.baselineAt) {
        if (!deps.dryRun) {
          await deps.store.recordHandled(alert.searchId, matches.map((m) => m.key), "baseline", nowIso)
          await deps.store.markBaselined(alert.searchId, nowIso)
        }
        summary.baselined++
        continue
      }
      if (!matches.length) { summary.skipped.noNewMatches++; continue }
      if (isRateLimited(alert.lastSentAt, now)) { summary.skipped.rateLimited++; continue }
      if (sentForUser >= ALERT_MAX_EMAILS_PER_USER_PER_RUN) { summary.skipped.userCap++; continue }

      if (email === undefined) email = await deps.store.getUserEmail(userId)
      if (!email) { summary.skipped.noEmail++; continue }

      const batch = matches.slice(0, ALERT_MAX_LISTINGS_PER_EMAIL)
      const unsubscribeUrl = `${deps.siteUrl}/api/discovery/alerts/unsubscribe?token=${encodeURIComponent(
        unsubscribeToken(alert.searchId, deps.unsubscribeSecret),
      )}`
      const { subject, html } = renderAlertEmail(alert, batch, { siteUrl: deps.siteUrl, unsubscribeUrl })
      if (deps.dryRun) { summary.emailsSent++; summary.listingsAlerted += batch.length; sentForUser++; continue }

      const ok = await deps.sendEmail(email, subject, html, {
        headers: {
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      })
      if (!ok) { summary.skipped.sendFailed++; continue } // nothing recorded → retried next run

      const keys = batch.map((m) => m.key)
      await deps.store.recordHandled(alert.searchId, keys, "email", nowIso)
      await deps.store.markSent(alert.searchId, nowIso)
      await deps.events.emit("search.matched", {
        searchId: alert.searchId,
        userId,
        listingKeys: keys,
        matchCount: keys.length,
      })
      summary.emailsSent++
      summary.listingsAlerted += keys.length
      sentForUser++
    }
  }
  return summary
}
