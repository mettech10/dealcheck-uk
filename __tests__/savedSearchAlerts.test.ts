import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"
import {
  ALERT_MAX_EMAILS_PER_USER_PER_RUN,
  ALERT_MAX_LISTINGS_PER_EMAIL,
  grossYieldOf,
  listingKey,
  matchesAlert,
  runSavedSearchAlerts,
  selectNewMatches,
  unsubscribeToken,
  verifyUnsubscribeToken,
  type AlertStore,
  type DiscoveryResultRow,
  type SavedSearchAlert,
} from "@/lib/discovery/alerts"
import { describeCriteria } from "@/lib/discovery/alertCriteria"
import { parseAlertThresholds } from "@/lib/discovery/alertRoutes"
import { savedSearchAlertLimit, SAVED_SEARCH_ALERT_LIMITS } from "@/lib/tiers"
import type { EventSink } from "@/lib/events"
import { SavedSearchAlerts } from "@/components/discovery/saved-search-alerts"

const SECRET = "test-secret"
const T0 = new Date("2026-12-01T08:00:00Z")
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000)

const row = (id: string, over: Partial<DiscoveryResultRow> = {}): DiscoveryResultRow => ({
  listing_url: `https://www.rightmove.co.uk/properties/${id}`,
  property_id: null,
  address: `${id} Test Street`,
  postcode: "M14 5AA",
  price: 150000,
  passed_tier1: true,
  dismissed_by_user: false,
  status: "analysed",
  best_strategy: "BTL",
  best_score: 75,
  tier1_signals: { estimatedGrossYield: 7 },
  full_analysis: { BTL: { summary: { grossYield: 8 } } },
  ...over,
})

const alert = (id: string, over: Partial<SavedSearchAlert> = {}): SavedSearchAlert => ({
  searchId: id,
  userId: "user-1",
  searchName: `Search ${id}`,
  createdAt: "2026-11-01T00:00:00Z",
  criteria: {},
  alertsEnabled: true,
  unsubscribedAt: null,
  lastSentAt: null,
  baselineAt: "2026-11-01T00:00:00Z",
  ...over,
})

/** In-memory store with the same contract as the Supabase one. */
function fakeStore(alerts: SavedSearchAlert[], results: Record<string, DiscoveryResultRow[]>, tier = "pro") {
  const handled = new Map<string, Map<string, string>>()
  const store: AlertStore & { handled: typeof handled; alerts: SavedSearchAlert[] } = {
    alerts,
    handled,
    listAlerts: async () => alerts.map((a) => ({ ...a })),
    getResults: async (id) => results[id] ?? [],
    getHandledKeys: async (id) => new Set(handled.get(id)?.keys() ?? []),
    recordHandled: async (id, keys, kind) => {
      const m = handled.get(id) ?? new Map()
      for (const k of keys) if (!m.has(k)) m.set(k, kind)
      handled.set(id, m)
    },
    markSent: async (id, at) => {
      const a = alerts.find((x) => x.searchId === id)
      if (a) a.lastSentAt = at
    },
    markBaselined: async (id, at) => {
      const a = alerts.find((x) => x.searchId === id)
      if (a) a.baselineAt = at
    },
    getUserEmail: async (u) => `${u}@example.test`,
    getUserTier: async () => tier,
  }
  return store
}

function harness(store: AlertStore, sendOk: boolean | (() => boolean) = true) {
  const sent: Array<{ to: string; subject: string; html: string; headers: Record<string, string> }> = []
  const events: Array<{ name: string; payload: unknown }> = []
  const sendEmail = vi.fn(async (to: string, subject: string, html: string, opts: { headers: Record<string, string> }) => {
    const ok = typeof sendOk === "function" ? sendOk() : sendOk
    if (ok) sent.push({ to, subject, html, headers: opts.headers })
    return ok
  })
  const sink: EventSink = { emit: async (name, payload) => void events.push({ name, payload }) }
  const run = (now: Date) =>
    runSavedSearchAlerts({
      store, sendEmail, events: sink, tierLimit: savedSearchAlertLimit,
      unsubscribeSecret: SECRET, siteUrl: "https://metalyzi.test", now: () => now,
    })
  return { sent, events, sendEmail, run }
}

describe("matcher", () => {
  test("with no thresholds, alerts on the PROCEED band (score 70+)", () => {
    expect(matchesAlert(row("a", { best_score: 70 }), {})).toBe(true)
    expect(matchesAlert(row("a", { best_score: 69 }), {})).toBe(false)
    expect(describeCriteria({})).toBe("score 70+")
  })

  test("score and yield thresholds both apply", () => {
    const c = { minScore: 60, minGrossYield: 7.5 }
    expect(matchesAlert(row("a", { best_score: 65 }), c)).toBe(true)
    expect(matchesAlert(row("a", { best_score: 55 }), c)).toBe(false)
    expect(matchesAlert(row("a", { full_analysis: { BTL: { summary: { grossYield: 7 } } } }), c)).toBe(false)
    expect(describeCriteria(c)).toBe("score 60+ and gross yield 7.5%+")
  })

  test("yield prefers the full analysis, else the Tier 1 area estimate", () => {
    expect(grossYieldOf(row("a"))).toEqual({ value: 8, basis: "analysis" })
    expect(grossYieldOf(row("a", { full_analysis: null, best_strategy: null }))).toEqual({ value: 7, basis: "estimate" })
    const yieldOnly = { minGrossYield: 6.5 }
    expect(matchesAlert(row("a", { full_analysis: null, best_score: null, status: "screened" }), yieldOnly)).toBe(true)
  })

  test("missing data, dismissed and Tier 1 failures never match", () => {
    expect(matchesAlert(row("a", { best_score: null }), { minScore: 50 })).toBe(false)
    expect(matchesAlert(row("a", { full_analysis: null, tier1_signals: null }), { minGrossYield: 5 })).toBe(false)
    expect(matchesAlert(row("a", { dismissed_by_user: true }), {})).toBe(false)
    expect(matchesAlert(row("a", { passed_tier1: false }), {})).toBe(false)
  })
})

describe("dedupe", () => {
  test("key prefers the canonical property; URLs are normalised", () => {
    expect(listingKey({ listing_url: "x", property_id: "abc" })).toBe("p:abc")
    expect(listingKey({ listing_url: "https://RM.co.uk/properties/1/?channel=RES#map" })).toBe(
      listingKey({ listing_url: "https://rm.co.uk/properties/1" }),
    )
  })

  test("drops handled keys and duplicates within a run; best score first", () => {
    const rows = [row("a", { best_score: 71 }), row("b", { best_score: 90 }), row("a", { best_score: 71 }), row("c")]
    const handled = new Set([listingKey(row("c"))])
    expect(selectNewMatches(rows, {}, handled).map((m) => m.address)).toEqual(["b Test Street", "a Test Street"])
  })
})

describe("dispatcher", () => {
  test("each new matching listing is emailed exactly once across runs", async () => {
    const results = { s1: [row("a"), row("b")] }
    const store = fakeStore([alert("s1")], results)
    const h = harness(store)

    const r1 = await h.run(T0)
    expect(r1.emailsSent).toBe(1)
    expect(r1.listingsAlerted).toBe(2)

    // Same listings next day: nothing new, no email.
    const r2 = await h.run(days(1))
    expect(r2.emailsSent).toBe(0)
    expect(r2.skipped.noNewMatches).toBe(1)

    // One new listing appears: only it is emailed.
    results.s1.push(row("c"))
    await h.run(days(2))
    expect(h.sent).toHaveLength(2)
    expect(h.sent[1].html).toContain("c Test Street")
    expect(h.sent[1].html).not.toContain("a Test Street")

    const counts = new Map<string, number>()
    for (const m of h.sent) for (const id of ["a", "b", "c"]) if (m.html.includes(`${id} Test Street`)) counts.set(id, (counts.get(id) ?? 0) + 1)
    expect(Object.fromEntries(counts)).toEqual({ a: 1, b: 1, c: 1 })
  })

  test("first run after alerts are switched on baselines without emailing", async () => {
    const results = { s1: [row("a")] }
    const store = fakeStore([alert("s1", { baselineAt: null })], results)
    const h = harness(store)
    const r = await h.run(T0)
    expect(r.baselined).toBe(1)
    expect(h.sent).toHaveLength(0)
    expect(store.handled.get("s1")?.get(listingKey(row("a")))).toBe("baseline")
    results.s1.push(row("b"))
    await h.run(days(1))
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0].html).toContain("b Test Street")
    expect(h.sent[0].html).not.toContain("a Test Street")
  })

  test("unsubscribed and switched-off alerts get no email", async () => {
    const store = fakeStore(
      [alert("s1", { unsubscribedAt: "2026-11-20T00:00:00Z" }), alert("s2", { alertsEnabled: false })],
      { s1: [row("a")], s2: [row("b")] },
    )
    const h = harness(store)
    const r = await h.run(T0)
    expect(h.sendEmail).not.toHaveBeenCalled()
    expect(r.skipped.unsubscribed).toBe(1)
    expect(r.skipped.disabled).toBe(1)
  })

  test("tier limit: free gets 1 alert (the oldest); the rest are skipped", async () => {
    const store = fakeStore(
      [alert("new", { createdAt: "2026-11-10T00:00:00Z" }), alert("old", { createdAt: "2026-11-01T00:00:00Z" })],
      { new: [row("a")], old: [row("b")] },
      "free",
    )
    const h = harness(store)
    const r = await h.run(T0)
    expect(r.skipped.overTierLimit).toBe(1)
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0].html).toContain("b Test Street")
  })

  test("rate limit: one email per saved search per 20 hours", async () => {
    const store = fakeStore([alert("s1", { lastSentAt: new Date(T0.getTime() - 2 * 3_600_000).toISOString() })], { s1: [row("a")] })
    const h = harness(store)
    expect((await h.run(T0)).skipped.rateLimited).toBe(1)
    expect(h.sent).toHaveLength(0)
    await h.run(new Date(T0.getTime() + 19 * 3_600_000))
    expect(h.sent).toHaveLength(1)
  })

  test(`at most ${ALERT_MAX_EMAILS_PER_USER_PER_RUN} emails per user per run`, async () => {
    const ids = ["s1", "s2", "s3", "s4"]
    const store = fakeStore(ids.map((id) => alert(id)), Object.fromEntries(ids.map((id) => [id, [row(id)]])))
    const h = harness(store)
    const r = await h.run(T0)
    expect(r.emailsSent).toBe(ALERT_MAX_EMAILS_PER_USER_PER_RUN)
    expect(r.skipped.userCap).toBe(1)
    await h.run(days(1))
    expect(h.sent).toHaveLength(4) // the held one goes out next run
  })

  test(`caps listings per email at ${ALERT_MAX_LISTINGS_PER_EMAIL}; the rest go next time`, async () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(`L${i}`, { best_score: 80 + (i % 5) }))
    const store = fakeStore([alert("s1")], { s1: rows })
    const h = harness(store)
    expect((await h.run(T0)).listingsAlerted).toBe(ALERT_MAX_LISTINGS_PER_EMAIL)
    expect((await h.run(days(1))).listingsAlerted).toBe(2)
    expect((await h.run(days(2))).emailsSent).toBe(0)
  })

  test("a failed send records nothing, so the listing is retried and sent once", async () => {
    let fail = true
    const store = fakeStore([alert("s1")], { s1: [row("a")] })
    const h = harness(store, () => !fail)
    const r1 = await h.run(T0)
    expect(r1.skipped.sendFailed).toBe(1)
    expect(store.handled.get("s1")).toBeUndefined()
    fail = false
    await h.run(days(1))
    await h.run(days(2))
    expect(h.sent).toHaveLength(1)
  })

  test("emits search.matched once per email with the listing keys", async () => {
    const store = fakeStore([alert("s1")], { s1: [row("a"), row("b")] })
    const h = harness(store)
    await h.run(T0)
    expect(h.events).toEqual([
      {
        name: "search.matched",
        payload: {
          searchId: "s1",
          userId: "user-1",
          listingKeys: [listingKey(row("a")), listingKey(row("b"))],
          matchCount: 2,
        },
      },
    ])
  })

  test("email carries a working unsubscribe link and List-Unsubscribe headers", async () => {
    const store = fakeStore([alert("s1")], { s1: [row("a")] })
    const h = harness(store)
    await h.run(T0)
    const m = h.sent[0]
    expect(m.to).toBe("user-1@example.test")
    expect(m.subject).toBe("1 new matching listing — Search s1")
    const url = m.headers["List-Unsubscribe"].slice(1, -1)
    expect(m.html).toContain(url.replace(/&/g, "&amp;"))
    expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
    const token = new URL(url).searchParams.get("token")
    expect(verifyUnsubscribeToken(token, SECRET)).toBe("s1")
  })

  test("without an unsubscribe secret nothing is sent", async () => {
    const store = fakeStore([alert("s1")], { s1: [row("a")] })
    const sendEmail = vi.fn(async () => true)
    const r = await runSavedSearchAlerts({
      store, sendEmail, events: { emit: async () => {} }, tierLimit: () => 10,
      unsubscribeSecret: "", siteUrl: "https://x.test", now: () => T0,
    })
    expect(r.ok).toBe(false)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  test("escapes listing text in the email", async () => {
    const store = fakeStore([alert("s1")], { s1: [row("a", { address: '<script>x</script> "Flat"' })] })
    const h = harness(store)
    await h.run(T0)
    expect(h.sent[0].html).not.toContain("<script>")
    expect(h.sent[0].html).toContain("&lt;script&gt;")
  })
})

describe("unsubscribe tokens", () => {
  test("round-trip; tampered or foreign tokens are rejected", () => {
    const t = unsubscribeToken("search-123", SECRET)
    expect(verifyUnsubscribeToken(t, SECRET)).toBe("search-123")
    expect(verifyUnsubscribeToken(t, "other-secret")).toBeNull()
    expect(verifyUnsubscribeToken(t.replace("search-123", "search-999"), SECRET)).toBeNull()
    expect(verifyUnsubscribeToken(`${t}x`, SECRET)).toBeNull()
    expect(verifyUnsubscribeToken("", SECRET)).toBeNull()
    expect(verifyUnsubscribeToken(null, SECRET)).toBeNull()
  })
})

describe("tier limits and input", () => {
  test("free 1, paid more; unknown tiers get the free limit", () => {
    expect(SAVED_SEARCH_ALERT_LIMITS.free).toBe(1)
    expect(savedSearchAlertLimit("pro")).toBeGreaterThan(1)
    expect(savedSearchAlertLimit("enterprise")).toBeGreaterThan(savedSearchAlertLimit("pro"))
    expect(savedSearchAlertLimit("mystery")).toBe(1)
    expect(savedSearchAlertLimit(null)).toBe(1)
  })

  test("thresholds parse blank as none and reject out-of-range values", () => {
    expect(parseAlertThresholds({})).toEqual({ minGrossYield: null, minScore: null })
    expect(parseAlertThresholds({ alertMinGrossYield: "7.5", alertMinScore: "64.6" })).toEqual({ minGrossYield: 7.5, minScore: 65 })
    expect(parseAlertThresholds({ alertMinScore: 101 })).toHaveProperty("error")
    expect(parseAlertThresholds({ alertMinGrossYield: "abc" })).toHaveProperty("error")
  })
})

describe("saved searches list", () => {
  test("shows alert state, thresholds and the tier allowance", () => {
    const html = renderToStaticMarkup(
      React.createElement(SavedSearchAlerts, {
        limit: 10,
        searches: [
          { id: "1", search_name: "M14 HMOs", postcode_areas: ["M14"], frequency: "daily", is_recurring: true, alert_min_gross_yield: 8, alert_min_score: null },
          { id: "2", search_name: "Leeds", postcode_areas: ["LS6"], frequency: "weekly", is_recurring: true, alert_unsubscribed_at: "2026-11-01" },
          { id: "3", search_name: "One-off", postcode_areas: ["B29"], frequency: null, is_recurring: false },
        ],
      }),
    )
    expect(html).toContain("1/10 email alerts on")
    expect(html).toContain("gross yield 8%+")
    expect(html).toContain("Unsubscribed from email")
    expect(html).not.toContain("One-off")
  })
})
