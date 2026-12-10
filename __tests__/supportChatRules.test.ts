import { describe, expect, it } from "vitest"
import { cleanBody, cleanEmail, cleanName, cleanPage, unreadCount } from "@/lib/support-chat/rules"

describe("support chat input", () => {
  it("accepts ordinary email addresses and rejects the rest", () => {
    expect(cleanEmail(" Jo.Bloggs@Example.co.uk ")).toBe("jo.bloggs@example.co.uk")
    expect(cleanEmail("no-at-sign")).toBeNull()
    expect(cleanEmail("a@b")).toBeNull()
    expect(cleanEmail("<x>@example.com")).toBeNull()
    expect(cleanEmail(42)).toBeNull()
  })

  it("keeps a name readable and short", () => {
    expect(cleanName("  Jo   <b>Bloggs</b> ")).toBe("Jo bBloggs/b")
    expect(cleanName("   ")).toBeNull()
    expect(cleanName("x".repeat(200))?.length).toBe(80)
  })

  it("keeps line breaks in a message but not control characters", () => {
    expect(cleanBody("  Hello\r\nthere\u0007  ")).toBe("Hello\nthere")
    expect(cleanBody("   ")).toBeNull()
    expect(cleanBody("x".repeat(4001))).toBeNull()
  })

  it("only takes a site path as the page", () => {
    expect(cleanPage("/analyse")).toBe("/analyse")
    expect(cleanPage("https://evil.example")).toBeNull()
    expect(cleanPage("/a?b=c")).toBeNull()
  })

  it("counts the team's replies since the user last looked", () => {
    const msgs = [
      { sender: "user" as const, created_at: "2026-12-10T10:00:00Z" },
      { sender: "owner" as const, created_at: "2026-12-10T10:05:00Z" },
      { sender: "owner" as const, created_at: "2026-12-10T10:10:00Z" },
    ]
    expect(unreadCount(msgs, null)).toBe(2)
    expect(unreadCount(msgs, "2026-12-10T10:06:00Z")).toBe(1)
    expect(unreadCount(msgs, "2026-12-10T11:00:00Z")).toBe(0)
  })
})
