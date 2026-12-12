import { afterEach, describe, expect, test } from "vitest"
import {
  PRIMARY_NAV,
  SECONDARY_NAV,
  profileInitial,
  profileName,
  isNavItemActive,
  visiblePrimaryNav,
} from "@/lib/app-nav"

const hrefs = [...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => item.href)

describe("tools rail routes", () => {
  const previous = process.env.NEXT_PUBLIC_LICENSING_CHECKER_V1

  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_LICENSING_CHECKER_V1
    else process.env.NEXT_PUBLIC_LICENSING_CHECKER_V1 = previous
  })

  test("primary tools use the live routes, not the mockup aliases", () => {
    expect(hrefs).toContain("/analyse")
    expect(hrefs).toContain("/discovery")
    expect(hrefs).toContain("/tools/compliance")
    expect(hrefs).toContain("/tools/licensing-checker")
    expect(hrefs).toContain("/mtd")
    expect(hrefs).toContain("/tools/personal-vs-ltd")
    expect(hrefs).not.toContain("/tools/licensing")
    expect(hrefs).not.toContain("/tools/mtd-pack")
    expect(hrefs).not.toContain("/tools/mtd")
    // Deal Screener is a Chrome extension. /screener/connect is not a tool page.
    expect(hrefs).not.toContain("/screener/connect")
    expect(hrefs.some((href) => href.includes("screener"))).toBe(false)
  })

  test("hides Licensing Checker when the feature flag is off", () => {
    process.env.NEXT_PUBLIC_LICENSING_CHECKER_V1 = "false"
    expect(
      visiblePrimaryNav().some((item) => item.href === "/tools/licensing-checker"),
    ).toBe(false)
    delete process.env.NEXT_PUBLIC_LICENSING_CHECKER_V1
    expect(
      visiblePrimaryNav().some((item) => item.href === "/tools/licensing-checker"),
    ).toBe(true)
  })

  test("active state follows the current pathname, including nested results", () => {
    const analyser = PRIMARY_NAV[0]
    expect(isNavItemActive("/analyse", analyser)).toBe(true)
    expect(isNavItemActive("/analyse/results", analyser)).toBe(true)
    expect(isNavItemActive("/discovery", analyser)).toBe(false)

    const compliance = PRIMARY_NAV.find((item) => item.href === "/tools/compliance")!
    expect(isNavItemActive("/tools/compliance", compliance)).toBe(true)
    expect(isNavItemActive("/tools/compliance/prop-1", compliance)).toBe(true)
    expect(isNavItemActive("/tools/compare", compliance)).toBe(false)

    const mtd = PRIMARY_NAV.find((item) => item.href === "/mtd")!
    expect(isNavItemActive("/mtd", mtd)).toBe(true)
    expect(isNavItemActive("/mtd/ledger", mtd)).toBe(true)
    expect(isNavItemActive("/mtd/pack", mtd)).toBe(true)
    expect(isNavItemActive("/mtd/share/abc", mtd)).toBe(true)

    const portfolio = SECONDARY_NAV.find((item) => item.href === "/tools/portfolio")!
    expect(isNavItemActive("/tools/portfolio", portfolio)).toBe(true)
    expect(isNavItemActive("/portfolio", portfolio)).toBe(true)
    expect(isNavItemActive("/tools/personal-vs-ltd", portfolio)).toBe(false)
  })
})

describe("sidebar profile row", () => {
  test("shows the name, else the start of the email", () => {
    expect(profileName({ name: "Precious Metu", email: "p@example.com" })).toBe("Precious Metu")
    expect(profileName({ name: "  ", email: "landlord@example.com" })).toBe("landlord")
    expect(profileName(null)).toBe("Your profile")
  })

  test("uses one initial for the avatar", () => {
    expect(profileInitial({ name: "precious" })).toBe("P")
    expect(profileInitial({ email: "landlord@example.com" })).toBe("L")
    expect(profileInitial({})).toBe("?")
  })
})
