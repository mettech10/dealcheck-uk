import { describe, expect, it } from "vitest"
import { GRACE_ENDS, inLaunchGrace, isLegacyFreeUser, trialForCheckout, TRIAL_DAYS } from "@/lib/trial"
import { FREE_MONTHLY_CAP, TIERS, TIERS_BY_ID } from "@/lib/tiers"

const OLD = "2026-11-02T10:00:00Z" // signed up on the Free plan
const NEW = "2026-12-12T10:00:00Z" // signed up after the change

describe("Dec 2026 plans", () => {
  it("has no Free plan on sale and no free allowance", () => {
    expect(TIERS.map((t) => t.id)).toEqual(["pay_per_analysis", "pro", "enterprise"])
    expect(FREE_MONTHLY_CAP).toBe(0)
    expect(TIERS_BY_ID.pro.price).toBe("24.99")
    expect(TIERS_BY_ID.pay_per_analysis.price).toBe("4.99")
    expect(TRIAL_DAYS).toBe(14)
  })
})

describe("trial rules", () => {
  it("gives new users 14 days through Stripe", () => {
    expect(trialForCheckout({ userCreatedAt: NEW, hadSubscriptionBefore: false })).toEqual({ kind: "days", days: 14 })
  })
  it("never gives a second trial", () => {
    expect(trialForCheckout({ userCreatedAt: NEW, hadSubscriptionBefore: true })).toEqual({ kind: "none" })
    expect(trialForCheckout({ userCreatedAt: OLD, hadSubscriptionBefore: true })).toEqual({ kind: "none" })
  })
  it("runs a legacy user's Stripe trial to the end of their grace", () => {
    const now = new Date("2026-12-15T12:00:00Z")
    expect(trialForCheckout({ userCreatedAt: OLD, hadSubscriptionBefore: false, now })).toEqual({ kind: "until", end: GRACE_ENDS })
  })
  it("keeps Stripe's 48-hour minimum near the end of grace", () => {
    const now = new Date("2026-12-24T09:00:00Z")
    const t = trialForCheckout({ userCreatedAt: OLD, hadSubscriptionBefore: false, now })
    expect(t.kind).toBe("until")
    if (t.kind === "until") expect(t.end.getTime() - now.getTime()).toBeGreaterThanOrEqual(48 * 3600 * 1000)
  })
  it("gives a legacy user no trial after grace has ended", () => {
    const now = new Date("2026-12-26T09:00:00Z")
    expect(trialForCheckout({ userCreatedAt: OLD, hadSubscriptionBefore: false, now })).toEqual({ kind: "none" })
  })
  it("grace covers only Free-era accounts, only until 25 Dec", () => {
    expect(isLegacyFreeUser(OLD)).toBe(true)
    expect(isLegacyFreeUser(NEW)).toBe(false)
    expect(inLaunchGrace(OLD, new Date("2026-12-24T23:59:00Z"))).toBe(true)
    expect(inLaunchGrace(OLD, new Date("2026-12-25T00:00:00Z"))).toBe(false)
    expect(inLaunchGrace(NEW, new Date("2026-12-12T12:00:00Z"))).toBe(false)
  })
})
