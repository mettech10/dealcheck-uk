import { describe, expect, test } from "vitest"
import { viewerFor } from "@/lib/viewer"

describe("viewerFor", () => {
  test("signed out is a guest whatever the tier", () => {
    expect(viewerFor(false, null)).toBe("guest")
    expect(viewerFor(false, "pro")).toBe("guest")
  })
  test("Pro and Enterprise get no trial pitch", () => {
    expect(viewerFor(true, "pro")).toBe("pro")
    expect(viewerFor(true, "enterprise")).toBe("pro")
  })
  test("signed in without Pro is a member", () => {
    expect(viewerFor(true, "free")).toBe("member")
    expect(viewerFor(true, "pay_per_analysis")).toBe("member")
    expect(viewerFor(true, null)).toBe("member")
  })
})
