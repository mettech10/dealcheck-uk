import { describe, expect, test } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import {
  COLOUR_ORDER,
  SCORE_BANDS,
  bandFromTotal,
  scoreBadgeClass,
  scoreColourHex,
  scoreTone,
  verdictFromScore,
} from "@/lib/score-bands"
import { bandFromTotal as bandFromDealScoring, scoreDeal } from "@/lib/dealScoring"
import { buildScoringInput } from "@/lib/buildScoringInput"
import { calculateAll } from "@/lib/calculations"
import { finalizeAnalysis } from "@/lib/finalize-analysis"
import type { PropertyFormData } from "@/lib/types"

describe("score bands", () => {
  test.each([
    [100, "Exceptional", "teal", "PROCEED"],
    [85, "Exceptional", "teal", "PROCEED"],
    [84, "Good Deal", "green", "PROCEED"],
    [70, "Good Deal", "green", "PROCEED"],
    [69, "Fair Deal", "amber", "REVIEW"],
    [55, "Fair Deal", "amber", "REVIEW"],
    [54, "Marginal", "orange", "REVIEW"],
    [40, "Marginal", "orange", "REVIEW"],
    [39, "Weak Deal", "red", "AVOID"],
    [25, "Weak Deal", "red", "AVOID"],
    [24, "Poor Deal", "red", "AVOID"],
    [0, "Poor Deal", "red", "AVOID"],
  ])("%i → %s / %s / %s", (total, label, colour, verdict) => {
    expect(bandFromTotal(total)).toEqual({ label, colour })
    expect(verdictFromScore(total)).toBe(verdict)
  })

  test("non-finite scores fall into the lowest band rather than throwing", () => {
    expect(bandFromTotal(Number.NaN).label).toBe("Poor Deal")
    expect(verdictFromScore(Number.NaN)).toBe("AVOID")
  })

  test("dealScoring re-exports the same bandFromTotal", () => {
    expect(bandFromDealScoring).toBe(bandFromTotal)
  })

  test("colour never gets better as the score falls", () => {
    let previous = Infinity
    for (let total = 100; total >= 0; total--) {
      const rank = COLOUR_ORDER.indexOf(bandFromTotal(total).colour)
      expect(rank).toBeLessThanOrEqual(previous)
      previous = rank
    }
  })

  test("bands are sorted high → low and every band is reachable", () => {
    const mins = SCORE_BANDS.map((b) => b.min)
    expect([...mins].sort((a, b) => b - a)).toEqual(mins)
    for (const band of SCORE_BANDS.slice(0, -1)) {
      expect(bandFromTotal(band.min).label).toBe(band.label)
    }
  })

  test("tone follows the verdict, and every colour helper agrees with the band", () => {
    for (let total = 0; total <= 100; total++) {
      const v = verdictFromScore(total)
      expect(scoreTone(total)).toBe(v === "PROCEED" ? "good" : v === "REVIEW" ? "ok" : "bad")
      expect(scoreColourHex(total)).toMatch(/^#[0-9a-f]{6}$/)
      expect(scoreBadgeClass(total)).toContain(
        { teal: "cyan", green: "emerald", amber: "amber", orange: "orange", red: "red" }[bandFromTotal(total).colour],
      )
    }
  })
})

/**
 * Hygiene: no component may carry its own score thresholds again. A
 * comparison of a "score" or "total" value against a two-digit number in
 * components/ means a second scale has crept back in.
 */
describe("no private score scales in components", () => {
  const roots = ["components"]
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.tsx?$/.test(name)) files.push(full)
    }
  }
  for (const root of roots) walk(path.resolve(__dirname, "..", root))

  test("components were found", () => {
    expect(files.length).toBeGreaterThan(10)
  })

  test("no score-threshold literals", () => {
    const offenders: string[] = []
    const pattern = /\b(?:score|total|dealScore)\b[\w.?]*\)?\s*(?:>=|>|<=|<)\s*\d{2}\b/i
    for (const file of files) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (pattern.test(line)) offenders.push(`${path.relative(process.cwd(), file)}:${i + 1}: ${line.trim()}`)
        })
    }
    expect(offenders).toEqual([])
  })

  test("legacy per-strategy scorers are not used by components", () => {
    const legacy = /\b(calculateDealScore|calculateBRRRRDealScore|calculateFlipDealScore)\b/
    expect(files.filter((f) => legacy.test(readFileSync(f, "utf8")))).toEqual([])
  })
})

describe("headline, what-if and stored fields agree", () => {
  // £215k BTL — the deal from the audit where the page showed two scores.
  const btl = {
    address: "QA", postcode: "M14 5AA", investmentType: "btl", purchasePrice: 215000,
    buyerType: "additional", purchaseType: "mortgage", depositPercentage: 25, interestRate: 5.5,
    mortgageTerm: 25, mortgageType: "interest-only", monthlyRent: 1150, voidWeeks: 2,
    managementFeePercent: 10, maintenancePercent: 8, maintenance: 0, insurance: 350, groundRent: 0,
    bills: 0, refurbishmentBudget: 0, legalFees: 1500, surveyCosts: 500, annualRentIncrease: 0,
  } as PropertyFormData

  test("stored label and verdict come from the canonical band", () => {
    const results = calculateAll(btl)
    const out = finalizeAnalysis(btl, results, {})
    const total = out.canonical_score!.total
    expect(out.deal_score).toBe(total)
    expect(out.deal_score_label).toBe(bandFromTotal(total).label)
    expect(out.verdict).toBe(verdictFromScore(total))
  })

  test("an unchanged what-if scenario reproduces the headline score and band", () => {
    const results = calculateAll(btl)
    const headline = scoreDeal(buildScoringInput(btl, results, undefined))
    const whatIf = scoreDeal(buildScoringInput({ ...btl }, calculateAll({ ...btl }), undefined))
    expect(whatIf.total).toBe(headline.total)
    expect(bandFromTotal(whatIf.total)).toEqual(bandFromTotal(headline.total))
  })

  test("development appraisal labels use the shared bands", () => {
    const dev = calculateAll({
      ...btl,
      investmentType: "development",
      devUnitMix: [{ unitType: "2-bed flat", count: 4, sizeM2: 70, salePricePerUnit: 230000 }],
      devBuildCostPerM2: 1900,
      devFinanceRate: 9,
    } as unknown as PropertyFormData).development
    expect(dev).toBeDefined()
    if (!dev) return
    expect(SCORE_BANDS.map((b) => b.label)).toContain(dev.dealScoreLabel)
    expect(dev.dealScoreLabel).toBe(bandFromTotal(dev.dealScore).label)
  })
})
