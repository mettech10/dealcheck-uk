import { describe, expect, test } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { TESTIMONIALS, displayableTestimonials, type Testimonial } from "@/lib/testimonials"

const base: Testimonial = {
  quote: "q", name: "n", title: "t", initials: "N", verified: true, consentRef: "ticket-1",
}

describe("testimonials", () => {
  test("only verified entries with a non-empty consentRef are shown", () => {
    const list: Testimonial[] = [
      { ...base, consentRef: "ok-1" },
      { ...base, verified: false, consentRef: "ok-2" },
      { ...base, consentRef: "" },
      { ...base, consentRef: "   " },
      { ...base, consentRef: undefined as unknown as string },
      { ...base, verified: "true" as unknown as boolean, consentRef: "ok-3" },
    ]
    expect(displayableTestimonials(list).map((t) => t.consentRef)).toEqual(["ok-1"])
  })

  test("ships with no testimonials, so the section renders nothing", () => {
    expect(TESTIMONIALS).toEqual([])
    expect(displayableTestimonials()).toEqual([])
  })

  test("landing copy makes no user-count or endorsement claims", () => {
    const src = ["components/landing/testimonials.tsx", "app/page.tsx"]
      .map((f) => readFileSync(path.resolve(__dirname, "..", f), "utf8"))
      .join("\n")
    expect(src).not.toMatch(/join (thousands|hundreds)|trusted by|thousands of/i)
  })
})
