/**
 * The written review may only quote figures it was given: any £ or % not
 * in the facts gets the reply rejected.
 */
import { describe, expect, test } from "vitest"
import { calculateAll } from "@/lib/calculations"
import { reviewDeal } from "@/lib/deal-review/checks"
import { buildFacts, figuresNotInFacts, parseWriteUp, proposalPlainText, writeUpText } from "@/lib/deal-review/prompt"
import type { PropertyFormData } from "@/lib/types"

const data = {
  address: "Prettywood, Heap Bridge",
  postcode: "BL9 7HX",
  purchasePrice: 200000,
  propertyType: "house",
  investmentType: "btl",
  bedrooms: 3,
  condition: "good",
  buyerType: "additional",
  refurbishmentBudget: 12000,
  legalFees: 1500,
  surveyCosts: 402,
  purchaseType: "mortgage",
  depositPercentage: 25,
  interestRate: 5.0,
  mortgageTerm: 25,
  mortgageType: "interest-only",
  monthlyRent: 950,
  voidWeeks: 2,
  managementFeePercent: 10,
  insurance: 300,
  maintenance: 0,
  maintenancePercent: 10,
  groundRent: 0,
  bills: 0,
  annualRentIncrease: 3,
} as PropertyFormData

const results = calculateAll(data)
const facts = buildFacts(data, results, reviewDeal(data, results, null))

describe("facts", () => {
  test("hold the key figures and the checks", () => {
    expect(facts).toContain("Purchase price: £200,000")
    expect(facts).toContain("Monthly rent: £950")
    expect(facts).toContain("CHECKS (done in code)")
    expect(facts).toContain("THE USER STILL NEEDS TO CHECK")
  })
})

describe("figure guard", () => {
  test("figures from the facts pass", () => {
    expect(figuresNotInFacts("Bought for £200,000 and let at £950 a month, against a 20% target.", facts)).toEqual([])
  })
  test("a figure the model made up is caught", () => {
    expect(figuresNotInFacts("Similar houses sell for £215,000 and rents rise 7.5%.", facts)).toEqual(["£215,000", "7.5%"])
  })
  test("abbreviated amounts are rejected", () => {
    expect(figuresNotInFacts("About £200k.", facts)).toEqual(["£200k"])
  })
})

describe("parsing the reply", () => {
  const reply = JSON.stringify({
    verdict: "It misses the 20% target.",
    doubleCheck: ["Survey cost"],
    risks: ["Thin evidence"],
    proposal: { deal: "A house for £200,000.", numbers: "Rent £950.", whyItWorks: "", evidence: "", risks: "", nextSteps: "View it." },
  })
  test("plain and fenced JSON both parse", () => {
    expect(parseWriteUp(reply)?.verdict).toBe("It misses the 20% target.")
    expect(parseWriteUp("```json\n" + reply + "\n```")?.proposal.deal).toBe("A house for £200,000.")
  })
  test("unusable replies give null", () => {
    expect(parseWriteUp("not json")).toBeNull()
    expect(parseWriteUp(JSON.stringify({ verdict: "x" }))).toBeNull()
  })
  test("copy text has headings and skips empty sections", () => {
    const w = parseWriteUp(reply)!
    const text = proposalPlainText(w)
    expect(text).toContain("The deal\nA house for £200,000.")
    expect(text).not.toContain("Why it works")
    expect(figuresNotInFacts(writeUpText(w), facts)).toEqual([])
  })
})

describe("key figures", () => {
  test("fees are listed, so the parts add up to the total", () => {
    const d = {
      address: "1 Test Street", postcode: "BL2 1AA", purchasePrice: 120000, propertyType: "house", investmentType: "btl",
      bedrooms: 2, condition: "good", buyerType: "additional", refurbishmentBudget: 7525, legalFees: 1500, surveyCosts: 500,
      purchaseType: "mortgage", depositPercentage: 25, interestRate: 5, mortgageTerm: 25, mortgageType: "interest-only",
      monthlyRent: 900, voidWeeks: 2, managementFeePercent: 10, insurance: 300, maintenance: 0, maintenancePercent: 10,
      groundRent: 0, bills: 0, annualRentIncrease: 3,
    } as unknown as PropertyFormData
    const results = calculateAll(d)
    const facts = buildFacts(d, results, reviewDeal(d, results))
    expect(facts).toContain("Legal fees: £1,500")
    expect(facts).toContain("Survey costs: £500")
    expect(results.totalPurchaseCost).toBe(120000 + results.sdltAmount + 1500 + 500 + 7525)
  })
})

