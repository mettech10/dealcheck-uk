import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { parsePortfolioPrefill, portfolioSnapshot } from "@/lib/portfolio-metrics"
import { portfolioDraftFromAnalysis, portfolioPrefillHref } from "@/lib/portfolio/fromAnalysis"
import {
  hpiRegionSlug,
  hpiResetPatch,
  indexLinkedValue,
  landRegistryHpi,
  monthsBack,
  parseHpiMonth,
  planHpiUpdate,
} from "@/lib/portfolio/hpi"
import { dueFixReminders, fixReminderDate, fixReminderDue, fixStatusLabel } from "@/lib/portfolio/reminders"
import { runPortfolioJobs, type PortfolioJobStore, type PortfolioRow } from "@/lib/portfolio/jobs"
import { ReviewBadges } from "@/components/portfolio/review-badges"
import type { PropertyFormData } from "@/lib/types"

const ANALYSIS_ID = "0f8fad5b-d9cb-469f-a165-70867728950e"
const deal = {
  address: "12 Test Road", postcode: "M14 5AA", investmentType: "btl", purchasePrice: 185000,
  propertyType: "house", propertyTypeDetail: "terraced", bedrooms: 3, condition: "good",
  buyerType: "additional", purchaseType: "mortgage", depositPercentage: 25, interestRate: 5,
  mortgageTerm: 25, mortgageType: "interest-only", monthlyRent: 950, voidWeeks: 2,
  managementFeePercent: 10, maintenancePercent: 10, maintenance: 0, insurance: 300,
  groundRent: 0, bills: 0, refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500,
  annualRentIncrease: 2,
} as unknown as PropertyFormData

describe("add from a saved deal", () => {
  const results = calculateAll(deal)
  const draft = portfolioDraftFromAnalysis(deal, results, ANALYSIS_ID)

  test("price, loan and rent are identical to the analysis", () => {
    expect(draft.purchase_price).toBe(185000)
    expect(draft.outstanding_mortgage).toBe(Math.round(results.mortgageAmount))
    expect(draft.outstanding_mortgage).toBe(138750)
    expect(draft.monthly_rent).toBe(950)
    expect(draft.monthly_mortgage).toBe(Math.round(results.monthlyMortgagePayment))
    expect(draft.monthly_expenses).toBe(Math.round(results.monthlyRunningCosts))
    expect(draft.current_value).toBe(185000)
  })

  test("carries the link, strategy, beds, type and rate", () => {
    expect(draft).toMatchObject({
      analysis_id: ANALYSIS_ID, strategy: "BTL", bedrooms: 3, property_type: "Terraced",
      mortgage_rate: 5, mortgage_type: "interest_only", postcode: "M14 5AA",
    })
  })

  test("survives the ?prefill= link unchanged", () => {
    const raw = decodeURIComponent(portfolioPrefillHref(draft).split("prefill=")[1])
    const parsed = parsePortfolioPrefill(raw)!
    for (const k of ["purchase_price", "outstanding_mortgage", "monthly_rent", "analysis_id"] as const) {
      expect(parsed[k]).toBe(draft[k])
    }
  })

  test("BRRRR is valued at ARV; bad ids and cash purchases are handled", () => {
    const brr = { ...deal, investmentType: "brr", arv: 240000 } as PropertyFormData
    expect(portfolioDraftFromAnalysis(brr, calculateAll(brr)).current_value).toBe(240000)
    expect(portfolioDraftFromAnalysis(deal, results, "not-a-uuid").analysis_id).toBeUndefined()
    const cash = { ...deal, purchaseType: "cash" } as PropertyFormData
    const c = portfolioDraftFromAnalysis(cash, calculateAll(cash))
    expect(c.outstanding_mortgage).toBe(0)
    expect(c.mortgage_rate).toBeUndefined()
  })
})

describe("UK HPI value updates", () => {
  const base = { auto_value_update: true, current_value: 200000 }

  test("value = base × latest ÷ base index, to the pound", () => {
    expect(indexLinkedValue(200000, 150, 153)).toBe(204000)
    expect(indexLinkedValue(200000, 0, 153)).toBe(200000)
  })

  test("first run records the base without changing the value", () => {
    const plan = planHpiUpdate(base, { month: "2026-09", index: 150 }, "manchester", "2026-12-09T00:00:00Z")
    expect(plan.kind).toBe("baseline")
    if (plan.kind !== "baseline") return
    expect(plan.patch).toEqual({
      hpi_region: "manchester", hpi_base_value: 200000, hpi_base_index: 150,
      hpi_base_month: "2026-09", hpi_last_month: "2026-09",
    })
    expect(plan.patch).not.toHaveProperty("current_value")
  })

  test("a newer month changes current value only, computed from the base (no compounding)", () => {
    const state = { ...base, hpi_region: "manchester", hpi_base_value: 200000, hpi_base_index: 150, hpi_base_month: "2026-09", hpi_last_month: "2026-09" }
    const p1 = planHpiUpdate(state, { month: "2026-10", index: 151.5 }, "manchester", "now")
    expect(p1.kind).toBe("update")
    if (p1.kind !== "update") return
    expect(p1.to).toBe(202000)
    expect(Object.keys(p1.patch).sort()).toEqual(["current_value", "hpi_last_month", "value_source", "value_updated_at"])
    const p2 = planHpiUpdate({ ...state, ...p1.patch }, { month: "2026-11", index: 153 }, "manchester", "now")
    expect(p2.kind === "update" && p2.to).toBe(204000)
  })

  test("same month again, auto off, or no index: nothing happens", () => {
    const state = { ...base, hpi_region: "leeds", hpi_base_value: 1, hpi_base_index: 100, hpi_base_month: "2026-09", hpi_last_month: "2026-10" }
    expect(planHpiUpdate(state, { month: "2026-10", index: 120 }, "leeds", "now").kind).toBe("none")
    expect(planHpiUpdate({ ...state, auto_value_update: false }, { month: "2026-11", index: 120 }, "leeds", "now").kind).toBe("none")
    expect(planHpiUpdate(state, null, "leeds", "now").kind).toBe("none")
  })

  test("a new area or a reset re-baselines", () => {
    const state = { ...base, hpi_region: "leeds", hpi_base_value: 1, hpi_base_index: 100, hpi_base_month: "2026-09", hpi_last_month: "2026-10" }
    expect(planHpiUpdate(state, { month: "2026-11", index: 120 }, "bradford", "now").kind).toBe("baseline")
    expect(planHpiUpdate({ ...state, ...hpiResetPatch() }, { month: "2026-11", index: 120 }, "leeds", "now").kind).toBe("baseline")
  })

  test("local authority names map to Land Registry region slugs", () => {
    expect(hpiRegionSlug("Manchester")).toBe("manchester")
    expect(hpiRegionSlug("Bristol, City of")).toBe("city-of-bristol")
    expect(hpiRegionSlug("Kingston upon Hull, City of")).toBe("city-of-kingston-upon-hull")
    expect(hpiRegionSlug("Westminster")).toBe("city-of-westminster")
    expect(hpiRegionSlug("Brighton and Hove")).toBe("brighton-and-hove")
    expect(hpiRegionSlug("King's Lynn and West Norfolk")).toBe("kings-lynn-and-west-norfolk")
    expect(hpiRegionSlug(null)).toBeNull()
  })

  test("parses a linked-data month resource; looks back to the latest published month", async () => {
    expect(parseHpiMonth({ result: { primaryTopic: { housePriceIndex: 152.3, refMonth: "2026-09" } } }, "2026-09")).toEqual({ month: "2026-09", index: 152.3 })
    expect(parseHpiMonth({ result: {} }, "2026-09")).toBeNull()
    expect(monthsBack(new Date("2026-12-09T00:00:00Z"), 2)).toBe("2026-10")

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("postcodes.io")) return new Response(JSON.stringify({ result: { admin_district: "Manchester" } }))
      if (url.endsWith("/manchester/month/2026-10.json")) return new Response(JSON.stringify({ result: { primaryTopic: { housePriceIndex: 151, refMonth: "2026-10" } } }))
      return new Response("{}", { status: 404 })
    })
    const hpi = landRegistryHpi(fetchImpl as unknown as typeof fetch, () => new Date("2026-12-09T00:00:00Z"))
    expect(await hpi.regionFor("m14 5aa")).toBe("manchester")
    expect(await hpi.latest("manchester")).toEqual({ month: "2026-10", index: 151 })
    await hpi.latest("manchester")
    await hpi.regionFor("M145AA")
    // 1 postcode lookup + Nov (404) + Oct; repeat calls are cached
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })
})

describe("fix expiry reminders", () => {
  const prop = { id: "p1", user_id: "u1", address: "12 Test Road", mortgage_fix_end_date: "2027-06-30" }

  test("due 6 months before the fix ends, not earlier", () => {
    expect(fixReminderDate("2027-06-30")).toBe("2026-12-30")
    expect(fixReminderDate("2027-08-31")).toBe("2027-02-28")
    expect(fixReminderDue(prop, new Date("2026-12-29T09:00:00Z"))).toBeNull()
    expect(fixReminderDue(prop, new Date("2026-12-30T09:00:00Z"))).toMatchObject({ fixEnd: "2027-06-30", monthsLeft: 6 })
  })

  test("fires once per date; a new date re-arms it", () => {
    const sent = { ...prop, fix_reminder_sent_for: "2027-06-30" }
    expect(fixReminderDue(sent, new Date("2027-01-15T00:00:00Z"))).toBeNull()
    expect(fixReminderDue({ ...sent, mortgage_fix_end_date: "2027-07-31" }, new Date("2027-02-01T00:00:00Z"))).not.toBeNull()
  })

  test("a fix that ended over 30 days ago is not reminded", () => {
    expect(fixReminderDue(prop, new Date("2027-07-15T00:00:00Z"))).not.toBeNull()
    expect(fixReminderDue(prop, new Date("2027-08-15T00:00:00Z"))).toBeNull()
  })

  test("groups by user, soonest first", () => {
    const rows = [
      { ...prop, id: "a", mortgage_fix_end_date: "2027-05-01" },
      { ...prop, id: "b", mortgage_fix_end_date: "2027-03-01" },
      { ...prop, id: "c", user_id: "u2", mortgage_fix_end_date: "2027-04-01" },
      { ...prop, id: "d", mortgage_fix_end_date: null },
    ]
    const due = dueFixReminders(rows, new Date("2027-01-10T00:00:00Z"))
    expect(due.get("u1")!.map((r) => r.propertyId)).toEqual(["b", "a"])
    expect(due.get("u2")).toHaveLength(1)
  })

  test("card label", () => {
    const today = new Date("2027-01-10T00:00:00Z")
    expect(fixStatusLabel("2027-05-20", today)).toEqual({ text: "Fix ends in 4 months", tone: "warn" })
    expect(fixStatusLabel("2027-01-20", today)?.tone).toBe("danger")
    expect(fixStatusLabel("2029-01-20", today)).toEqual({ text: "Fix ends Jan 2029", tone: "info" })
    expect(fixStatusLabel(null, today)).toBeNull()
  })
})

describe("daily job", () => {
  function fake(rows: PortfolioRow[]) {
    const updates: Array<{ id: string; patch: Record<string, unknown> }> = []
    const store: PortfolioJobStore = {
      listFixRows: async () => rows.filter((r) => r.mortgage_fix_end_date).map((r) => ({ ...r })),
      listAutoValueRows: async () => rows.filter((r) => r.auto_value_update).map((r) => ({ ...r })),
      update: async (id, patch) => {
        updates.push({ id, patch })
        Object.assign(rows.find((r) => r.id === id)!, patch)
      },
      getUserEmail: async (u) => `${u}@example.test`,
    }
    return { store, updates }
  }
  const hpi = {
    regionFor: async () => "manchester",
    latest: async () => ({ month: "2026-10", index: 153 }),
  }
  const row = (over: Partial<PortfolioRow>): PortfolioRow => ({
    id: "p1", user_id: "u1", address: "12 Test Road", postcode: "M14 5AA",
    purchase_price: 185000, current_value: 200000, outstanding_mortgage: 138750,
    monthly_rent: 950, monthly_mortgage: 578, monthly_expenses: 200, ...over,
  })

  test("a reminder email goes out once, even across days", async () => {
    const rows = [row({ mortgage_fix_end_date: "2027-06-30" })]
    const { store } = fake(rows)
    const sendEmail = vi.fn(async () => true)
    const deps = { store, hpi, sendEmail, siteUrl: "https://metalyzi.test" }
    await runPortfolioJobs({ ...deps, now: () => new Date("2027-01-02T07:00:00Z") })
    await runPortfolioJobs({ ...deps, now: () => new Date("2027-01-03T07:00:00Z") })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const [to, subject, html] = sendEmail.mock.calls[0] as unknown as [string, string, string]
    expect(to).toBe("u1@example.test")
    expect(subject).toContain("30 June 2027")
    expect(html).toContain("/tools/portfolio")
    expect(rows[0].fix_reminder_sent_for).toBe("2027-06-30")
  })

  test("a failed send is retried the next day", async () => {
    const rows = [row({ mortgage_fix_end_date: "2027-06-30" })]
    const { store } = fake(rows)
    const sendEmail = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const deps = { store, hpi, sendEmail, siteUrl: "x" }
    const s1 = await runPortfolioJobs({ ...deps, now: () => new Date("2027-01-02T07:00:00Z") })
    expect(s1.fixReminders.failed).toBe(1)
    await runPortfolioJobs({ ...deps, now: () => new Date("2027-01-03T07:00:00Z") })
    await runPortfolioJobs({ ...deps, now: () => new Date("2027-01-04T07:00:00Z") })
    expect(sendEmail).toHaveBeenCalledTimes(2)
  })

  test("HPI update writes the value and derived columns, never price, loan or rent", async () => {
    const rows = [row({ auto_value_update: true, hpi_region: "manchester", hpi_base_value: 200000, hpi_base_index: 150, hpi_base_month: "2026-08", hpi_last_month: "2026-08" })]
    const { store, updates } = fake(rows)
    const s = await runPortfolioJobs({ store, hpi, sendEmail: async () => true, siteUrl: "x", now: () => new Date("2026-12-09T00:00:00Z") })
    expect(s.hpi.updated).toBe(1)
    const patch = updates[0].patch
    expect(patch.current_value).toBe(204000)
    for (const k of ["purchase_price", "outstanding_mortgage", "monthly_rent", "monthly_mortgage", "monthly_expenses"]) {
      expect(patch).not.toHaveProperty(k)
    }
    const expected = portfolioSnapshot({ purchase_price: 185000, current_value: 204000, outstanding_mortgage: 138750, monthly_rent: 950, monthly_mortgage: 578, monthly_expenses: 200 })
    expect(patch).toMatchObject(expected)
    // Running again the same month does nothing.
    await runPortfolioJobs({ store, hpi, sendEmail: async () => true, siteUrl: "x", now: () => new Date("2026-12-10T00:00:00Z") })
    expect(updates).toHaveLength(1)
  })

  test("dry run writes and sends nothing", async () => {
    const rows = [row({ mortgage_fix_end_date: "2027-06-30", auto_value_update: true })]
    const { store, updates } = fake(rows)
    const sendEmail = vi.fn(async () => true)
    const s = await runPortfolioJobs({ store, hpi, sendEmail, siteUrl: "x", dryRun: true, now: () => new Date("2027-01-02T00:00:00Z") })
    expect(s.fixReminders.properties).toBe(1)
    expect(s.hpi.baselined).toBe(1)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(updates).toHaveLength(0)
  })
})

describe("portfolio card review line", () => {
  test("shows the fix countdown and the HPI source", () => {
    const html = renderToStaticMarkup(
      React.createElement(ReviewBadges, {
        p: { mortgage_fix_end_date: "2027-05-20", auto_value_update: true, value_source: "hpi", hpi_last_month: "2026-10" },
        today: new Date("2027-01-10T00:00:00Z"),
      }),
    )
    expect(html).toContain("Fix ends in 4 months")
    expect(html).toContain("UK HPI (Oct 2026)")
    expect(html).toContain("gov.uk")
  })

  test("renders nothing when neither is set", () => {
    expect(renderToStaticMarkup(React.createElement(ReviewBadges, { p: {} }))).toBe("")
  })
})
