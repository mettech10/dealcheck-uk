import { describe, expect, it } from "vitest"
import {
  FREE_MONTHLY_CAP,
  PAY_PER_ANALYSIS_PENCE,
  PRO_MONTHLY_PENCE,
  TIERS,
  TRIAL_DAYS,
  isUnlimitedTier,
  tierFromId,
  trialDaysLeft,
} from "@/lib/tiers"
import { permissionsForTier } from "@/lib/permissions"
import { deriveCanAnalyse } from "@/lib/usageGate"

describe("2026-12 pricing: 7-day trial, no free plan", () => {
  it("prices Pay Per Analysis at £5 and Pro at £24.99", () => {
    expect(PAY_PER_ANALYSIS_PENCE).toBe(500)
    expect(PRO_MONTHLY_PENCE).toBe(2499)
    expect(tierFromId("pay_per_analysis").price).toBe("5")
    expect(tierFromId("pro").price).toBe("24.99")
  })

  it("shows the trial, not a free plan, on pricing pages", () => {
    expect(TIERS.map((t) => t.id)).toEqual(["trial", "pay_per_analysis", "pro", "enterprise"])
    expect(TRIAL_DAYS).toBe(7)
    expect(FREE_MONTHLY_CAP).toBe(0)
  })

  it("gives the trial full Pro access", () => {
    expect(isUnlimitedTier("trial")).toBe(true)
    const perms = permissionsForTier("trial")
    expect(perms.analysesPerMonth).toBe("unlimited")
    expect(perms.canExportPDF).toBe(true)
    expect(perms.canSaveDeals).toBe(true)
    expect(tierFromId("trial").unlocks.pdfExport).toBe(true)
  })

  it("gives an ended trial no free analyses", () => {
    expect(isUnlimitedTier("free")).toBe(false)
    expect(permissionsForTier("free").analysesPerMonth).toBe(0)
    expect(permissionsForTier("free").canExportPDF).toBe(false)
    expect(
      deriveCanAnalyse({ isUnlimited: false, creditBalance: 0, freeUsed: 0, freeLimit: FREE_MONTHLY_CAP }),
    ).toBe(false)
    expect(
      deriveCanAnalyse({ isUnlimited: false, creditBalance: 1, freeUsed: 0, freeLimit: FREE_MONTHLY_CAP }),
    ).toBe(true)
  })

  it("counts whole days left in the trial", () => {
    const now = new Date("2026-12-08T12:00:00Z")
    expect(trialDaysLeft("2026-12-15T12:00:00Z", now)).toBe(7)
    expect(trialDaysLeft("2026-12-08T13:00:00Z", now)).toBe(1)
    expect(trialDaysLeft("2026-12-08T11:00:00Z", now)).toBe(0)
    expect(trialDaysLeft(null, now)).toBe(0)
  })
})
