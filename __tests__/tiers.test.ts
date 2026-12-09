/**
 * P3-12 — tier gating table and pricing.
 *
 * Basic accuracy (transaction tax, ICR stress) is free on every tier;
 * value features (PDF, saved deals, portfolio size, deal comparison)
 * stay gated exactly as before. Annual Pro is 12 months for the price
 * of 10 and is only sold when the flag is on.
 */
import { describe, expect, test, vi } from "vitest"

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }))
vi.mock("@/lib/usageGate", () => ({ checkCanAnalyse: vi.fn() }))

import { TIERS, TIERS_BY_ID, FREE_MONTHLY_CAP, type TierId } from "@/lib/tiers"
import { permissionsForTier } from "@/lib/permissions"
import {
  ANNUAL_MONTHS_CHARGED,
  annualOfferVisible,
  checkoutPlan,
  intervalAvailable,
  parseAnnualFlag,
  parseInterval,
  priceFor,
  priceLabel,
} from "@/lib/pricing"

/** The gating table. Changing a row here is a pricing decision, not a refactor. */
const GATING: Record<
  TierId,
  {
    transactionTax: boolean
    icrStress: boolean
    pdfExport: boolean
    canSaveDeals: boolean
    savedDealsLimit: number | "unlimited"
    portfolioLimit: number | "unlimited"
    compareDealsLimit: number
    compareDealsCanExportPDF: boolean
    analysesPerMonth: number | "unlimited"
  }
> = {
  free: {
    transactionTax: true, icrStress: true, pdfExport: false, canSaveDeals: false, savedDealsLimit: 0,
    portfolioLimit: 3, compareDealsLimit: 2, compareDealsCanExportPDF: false, analysesPerMonth: 3,
  },
  pay_per_analysis: {
    // Static PDF flag is false: the PDF is unlocked per paid analysis (canExportPDFForAnalysis).
    transactionTax: true, icrStress: true, pdfExport: false, canSaveDeals: true, savedDealsLimit: 1,
    portfolioLimit: 3, compareDealsLimit: 3, compareDealsCanExportPDF: false, analysesPerMonth: "unlimited",
  },
  pro: {
    transactionTax: true, icrStress: true, pdfExport: true, canSaveDeals: true, savedDealsLimit: "unlimited",
    portfolioLimit: "unlimited", compareDealsLimit: 3, compareDealsCanExportPDF: true, analysesPerMonth: "unlimited",
  },
  enterprise: {
    transactionTax: true, icrStress: true, pdfExport: true, canSaveDeals: true, savedDealsLimit: "unlimited",
    portfolioLimit: "unlimited", compareDealsLimit: 3, compareDealsCanExportPDF: true, analysesPerMonth: "unlimited",
  },
}

describe("gating table", () => {
  for (const tierId of Object.keys(GATING) as TierId[]) {
    test(tierId, () => {
      const row = GATING[tierId]
      const tier = TIERS_BY_ID[tierId]
      const perms = permissionsForTier(tierId)
      expect({
        transactionTax: tier.unlocks.transactionTax,
        icrStress: tier.unlocks.icrStress,
        pdfExport: perms.canExportPDF,
        canSaveDeals: perms.canSaveDeals,
        savedDealsLimit: perms.savedDealsLimit,
        portfolioLimit: perms.portfolioLimit,
        compareDealsLimit: perms.compareDealsLimit,
        compareDealsCanExportPDF: perms.compareDealsCanExportPDF,
        analysesPerMonth: perms.analysesPerMonth,
      }).toEqual(row)
    })
  }

  test("free users see tax and ICR on every strategy", () => {
    const free = TIERS_BY_ID.free
    expect(free.unlocks.transactionTax).toBe(true)
    expect(free.unlocks.icrStress).toBe(true)
    expect(free.strategies).toHaveLength(6)
    expect(FREE_MONTHLY_CAP).toBe(3)
  })

  test("PDF is still paid: free has it locked, paid tiers sell it", () => {
    expect(TIERS_BY_ID.free.unlocks.pdfExport).toBe(false)
    expect(TIERS_BY_ID.free.features.find((f) => /PDF/.test(f.text))?.locked).toBe(true)
    for (const id of ["pay_per_analysis", "pro", "enterprise"] as const) {
      expect(TIERS_BY_ID[id].unlocks.pdfExport).toBe(true)
    }
  })

  test("prices are unchanged", () => {
    expect(TIERS.map((t) => [t.id, t.price ?? t.priceLabel])).toEqual([
      ["free", "0"],
      ["pay_per_analysis", "2.99"],
      ["pro", "19.99"],
      ["enterprise", "Custom pricing"],
    ])
  })
})

describe("annual pricing", () => {
  test("annual Pro = 10 × monthly, 2 months free", () => {
    expect(ANNUAL_MONTHS_CHARGED).toBe(10)
    const q = priceFor("pro", "year")!
    expect(q.amountPence).toBe(19990)
    expect(q.display).toBe("£199.90")
    expect(q.period).toBe("per year")
    expect(q.monthlyEquivalent).toBe("£16.66")
    expect(q.savingPence).toBe(3998)
    expect(q.saving).toBe("£39.98")
    // 12 × monthly − annual = exactly two months
    expect(q.savingPence).toBe(priceFor("pro", "month")!.amountPence * 2)
  })

  test("monthly and one-off quotes come straight from tiers", () => {
    expect(priceFor("pro", "month")).toMatchObject({ amountPence: 1999, display: "£19.99", period: "per month" })
    expect(priceFor("pay_per_analysis")).toMatchObject({ amountPence: 299, display: "£2.99" })
    expect(priceFor("free")!.amountPence).toBe(0)
    expect(priceFor("enterprise")).toBeNull()
    expect(priceLabel("pro")).toBe("£19.99/month")
    expect(priceLabel("pro", "year")).toBe("£199.90/year")
    expect(priceLabel("pay_per_analysis")).toBe("£2.99 one-off")
  })

  test("only Pro is sold annually", () => {
    expect(intervalAvailable("pro", "year")).toBe(true)
    expect(intervalAvailable("pay_per_analysis", "year")).toBe(false)
    expect(intervalAvailable("free", "month")).toBe(false)
    expect(parseInterval("year")).toBe("year")
    expect(parseInterval("weekly")).toBe("month")
    expect(parseInterval(undefined)).toBe("month")
  })
})

describe("annual flag", () => {
  test("parses off/on/ab; anything else is off", () => {
    expect(parseAnnualFlag(undefined)).toBe("off")
    expect(parseAnnualFlag("ON")).toBe("on")
    expect(parseAnnualFlag(" ab ")).toBe("ab")
    expect(parseAnnualFlag("true")).toBe("off")
  })

  test("A/B bucketing is stable and roughly 50/50", () => {
    expect(annualOfferVisible("on", null)).toBe(true)
    expect(annualOfferVisible("off", "x")).toBe(false)
    expect(annualOfferVisible("ab", null)).toBe(false)
    expect(annualOfferVisible("ab", "visitor-1")).toBe(annualOfferVisible("ab", "visitor-1"))
    let shown = 0
    for (let i = 0; i < 2000; i++) if (annualOfferVisible("ab", `v${i}`)) shown++
    expect(shown).toBeGreaterThan(900)
    expect(shown).toBeLessThan(1100)
  })
})

describe("checkout plan", () => {
  test("annual is refused while the flag is off, even if a client asks", () => {
    expect(checkoutPlan("pro", "year", {})).toEqual({ error: "Annual billing is not available" })
    expect("error" in checkoutPlan("pay_per_analysis", "year", { NEXT_PUBLIC_PRICING_ANNUAL: "on" })).toBe(true)
  })

  test("monthly Pro and the deal pack behave as before", () => {
    expect(checkoutPlan("pro", "month", { NEXT_PUBLIC_STRIPE_PRICE_PRO: "price_pro" })).toEqual({
      mode: "subscription", interval: "month", priceId: "price_pro",
    })
    expect(checkoutPlan("pay_per_analysis", "month", { STRIPE_PRICE_ID_PAY_PER_DEAL: "price_ppa" })).toEqual({
      mode: "payment", interval: "month", priceId: "price_ppa",
    })
    const inlinePro = checkoutPlan("pro", "month", {})
    expect(inlinePro).toMatchObject({ mode: "subscription", inline: { unitAmount: 1999, recurring: { interval: "month" } } })
    const inlinePpa = checkoutPlan("pay_per_analysis", "month", {})
    expect(inlinePpa).toMatchObject({ mode: "payment", inline: { unitAmount: 299 } })
    expect((inlinePpa as { inline: { recurring?: unknown } }).inline.recurring).toBeUndefined()
  })

  test("annual Pro uses its own price id, or a yearly inline price", () => {
    const env = { NEXT_PUBLIC_PRICING_ANNUAL: "ab", NEXT_PUBLIC_STRIPE_PRICE_PRO: "price_pro" }
    expect(checkoutPlan("pro", "year", { ...env, STRIPE_PRICE_ID_PRO_ANNUAL: "price_pro_y" })).toEqual({
      mode: "subscription", interval: "year", priceId: "price_pro_y",
    })
    // Never falls back to the monthly price id for an annual purchase.
    expect(checkoutPlan("pro", "year", env)).toMatchObject({
      mode: "subscription",
      interval: "year",
      inline: { unitAmount: 19990, recurring: { interval: "year" } },
    })
  })
})
