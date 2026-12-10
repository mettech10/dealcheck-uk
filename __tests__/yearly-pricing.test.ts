import { describe, expect, it } from "vitest"
import { checkoutPlan, priceFor, priceLabel } from "@/lib/pricing"
import { calculateSDLT } from "@/lib/calculations"

describe("yearly Pro", () => {
  it("is 12 months for the price of 10", () => {
    const y = priceFor("pro", "year")!
    expect(y.display).toBe("£199.90")
    expect(y.monthlyEquivalent).toBe("£16.66")
    expect(y.saving).toBe("£39.98")
    expect(priceLabel("pro", "year")).toBe("£199.90/year")
  })
  it("keeps monthly prices unchanged", () => {
    expect(priceFor("pro", "month")!.display).toBe("£19.99")
    expect(priceFor("pay_per_analysis", "month")!.display).toBe("£2.99")
  })
  it("never uses the monthly price id for a yearly checkout", () => {
    const env = { NEXT_PUBLIC_STRIPE_PRICE_PRO: "price_month" }
    const plan = checkoutPlan("pro", "year", env)
    expect("error" in plan).toBe(false)
    if ("error" in plan) return
    expect(plan.priceId).toBeUndefined()
    expect(plan.inline.unitAmount).toBe(19990)
    expect(plan.inline.recurring).toEqual({ interval: "year" })
    expect(plan.mode).toBe("subscription")
  })
  it("uses the yearly price id when set", () => {
    const plan = checkoutPlan("pro", "year", { NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL: "price_year" })
    expect("error" in plan ? null : plan.priceId).toBe("price_year")
  })
  it("refuses yearly pay-per-analysis", () => {
    expect("error" in checkoutPlan("pay_per_analysis", "year", {})).toBe(true)
  })
  it("keeps monthly checkout as before", () => {
    const pro = checkoutPlan("pro", "month", { NEXT_PUBLIC_STRIPE_PRICE_PRO: "price_month" })
    expect("error" in pro ? null : pro.priceId).toBe("price_month")
    const ppa = checkoutPlan("pay_per_analysis", "month", {})
    expect("error" in ppa ? null : [ppa.mode, ppa.inline.unitAmount]).toEqual(["payment", 299])
  })
})

describe("home page SDLT slider figures", () => {
  it("matches the brief's examples", () => {
    expect(calculateSDLT(250_000, "additional", "residential").total).toBe(15_000)
    expect(calculateSDLT(250_000, "standard", "residential").total).toBe(2_500)
    expect(calculateSDLT(395_000, "standard", "residential").total).toBe(9_750)
  })
})
