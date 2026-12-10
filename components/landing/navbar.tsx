"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Menu,
  X,
  User,
  LogOut,
  ChevronDown,
  ChevronRight,
} from "lucide-react"
import { signOut } from "@/app/auth/actions"
import { CreditsPill } from "@/components/landing/credits-pill"
import { ThemeToggle } from "@/components/theme-toggle"

import { toolsMenuItems } from "@/lib/nav/tools"

interface NavbarProps {
  user?: { email?: string; name?: string } | null
}

const TOOLS = toolsMenuItems()

/** Map raw tier id from /api/usage to a friendly label + badge tone. */
function tierMeta(tier: string | null): { label: string; tone: "teal" | "muted" | "amber" } {
  switch (tier) {
    case "pro":              return { label: "Pro",              tone: "teal" }
    case "enterprise":       return { label: "Enterprise",       tone: "teal" }
    case "pay_per_analysis": return { label: "Pay Per Analysis", tone: "amber" }
    case "free":
    default:                 return { label: "Free",             tone: "muted" }
  }
}

export function Navbar({ user }: NavbarProps) {
  const pathname = usePathname()
  // Deal Discovery lives at /discovery but sits in the Tools menu, so it
  // must light the Tools tab too.
  const isToolsActive =
    (pathname?.startsWith("/tools") ||
      pathname?.startsWith("/discovery") ||
      pathname?.startsWith("/mtd")) ?? false

  // ── Mobile main menu ──
  const [mobileOpen, setMobileOpen] = useState(false)
  // ── Mobile Tools sub-menu (in-place expand) ──
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false)

  // ── Desktop Tools dropdown ──
  const [toolsOpen, setToolsOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const dropdownRef = useRef<HTMLDivElement | null>(null)

  // ── Desktop Account popover (replaces standalone Account link) ──
  const [accountOpen, setAccountOpen] = useState(false)
  const [tierId, setTierId] = useState<string | null>(null)
  const [tierLoading, setTierLoading] = useState(false)
  const accountTriggerRef = useRef<HTMLButtonElement | null>(null)
  const accountPopoverRef = useRef<HTMLDivElement | null>(null)

  // Fetch tier the first time the popover opens (cached after).
  useEffect(() => {
    if (!accountOpen || !user || tierId !== null) return
    setTierLoading(true)
    fetch("/api/usage")
      .then((r) => r.json())
      .then((j) => setTierId(j.tier ?? "free"))
      .catch(() => setTierId("free"))
      .finally(() => setTierLoading(false))
  }, [accountOpen, user, tierId])

  // Click-outside close (Tools + Account popover)
  useEffect(() => {
    if (!toolsOpen && !accountOpen) return
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        toolsOpen &&
        triggerRef.current && !triggerRef.current.contains(t) &&
        dropdownRef.current && !dropdownRef.current.contains(t)
      ) {
        setToolsOpen(false)
      }
      if (
        accountOpen &&
        accountTriggerRef.current && !accountTriggerRef.current.contains(t) &&
        accountPopoverRef.current && !accountPopoverRef.current.contains(t)
      ) {
        setAccountOpen(false)
      }
    }
    document.addEventListener("mousedown", onMouseDown)
    return () => document.removeEventListener("mousedown", onMouseDown)
  }, [toolsOpen, accountOpen])

  // Escape closes both desktop dropdowns
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setToolsOpen(false)
        setAccountOpen(false)
      }
    }
    document.addEventListener("keydown", onEscape)
    return () => document.removeEventListener("keydown", onEscape)
  }, [])

  const linkCls =
    "flex min-h-11 items-center whitespace-nowrap px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
  const ctaCls =
    "inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-cta px-5 text-sm font-bold text-cta-foreground transition-colors hover:bg-cta-hover dark:bg-primary dark:text-primary-foreground"

  return (
    <header
      className={`sticky top-0 overflow-visible bg-[rgba(253,252,248,0.92)] backdrop-blur-[12px] dark:border-b dark:border-border/50 dark:bg-background/80 ${
        toolsOpen || accountOpen ? "z-[200]" : "z-50"
      }`}
    >
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-[1120px] items-center gap-2 overflow-visible px-6 py-3.5"
      >
        <Link href="/" className="mr-auto flex items-center gap-2.5" aria-label="Metalyzi home">
          {/* Navy logo in light mode, original teal logo in dark mode */}
          <Image
            src="/logo-mark-navy.png"
            alt=""
            width={28}
            height={28}
            className="size-7 object-contain dark:hidden"
          />
          <Image
            src="/logo.png"
            alt=""
            width={28}
            height={28}
            className="hidden size-7 object-contain dark:block"
          />
          <span className="font-heading text-[17px] font-extrabold tracking-[-0.03em] text-foreground">
            Metalyzi
          </span>
        </Link>

        {/* Desktop nav */}
        <div className="hidden items-center gap-1 md:flex">
          <a href="/#features" className={linkCls}>
            Features
          </a>
          <a href="/#how-it-works" className={linkCls}>
            How it works
          </a>
          <a href="/#pricing" className={linkCls}>
            Pricing
          </a>

          {/* ── Tools dropdown ───────────────────────────────────
              Click toggles; hover also opens. Do not close on mouseleave
              (that hid the submenu at 1280×800 during live QA). Close via
              click-outside, Escape, or choosing an item. */}
          <div
            className="relative overflow-visible"
            onMouseEnter={() => setToolsOpen(true)}
          >
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              aria-controls="tools-menu"
              className={`flex min-h-11 items-center gap-1 px-3 text-sm transition-colors hover:text-foreground ${
                isToolsActive || toolsOpen ? "font-bold text-foreground" : "font-medium text-muted-foreground"
              }`}
            >
              Tools
              <ChevronDown
                className={`size-3.5 transition-transform duration-200 ${
                  toolsOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {toolsOpen && (
              <div
                id="tools-menu"
                ref={dropdownRef}
                role="menu"
                data-testid="tools-menu"
                className="absolute left-1/2 top-full z-[1000] w-[240px] max-h-[min(70vh,28rem)] -translate-x-1/2 overflow-y-auto overflow-x-visible pt-2 animate-tools-dropdown"
              >
                <div className="rounded-[20px] border border-border bg-popover p-2 dark:rounded-xl dark:shadow-2xl">
                  {TOOLS.map((t) => (
                    <Link
                      key={t.href}
                      href={t.href}
                      role="menuitem"
                      onClick={() => setToolsOpen(false)}
                      className="block rounded-full px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-quiet"
                    >
                      {t.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Desktop auth area */}
        <div className="ml-2 hidden items-center gap-2 md:flex">
          {/* Theme toggle kept for now; ask Precious before removing it. */}
          <ThemeToggle />
          {user ? (
            <>
              {/* Credits pill: always-visible balance / Pro / free counter. */}
              <CreditsPill />

              {/* ── User pill → Account popover ────────────────────── */}
              <div className="relative">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-expanded={accountOpen}
                  aria-haspopup="dialog"
                  className={`flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors hover:text-foreground ${
                    accountOpen ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <User className="size-4" />
                  <span className="max-w-[120px] truncate">
                    {user.name || user.email}
                  </span>
                </button>

                {accountOpen && (
                  <AccountPopover
                    popoverRef={accountPopoverRef}
                    user={user}
                    tierId={tierId}
                    tierLoading={tierLoading}
                    onClose={() => setAccountOpen(false)}
                  />
                )}
              </div>

              <form action={signOut}>
                <Button variant="ghost" size="icon" type="submit" className="size-11">
                  <LogOut className="size-4" />
                  <span className="sr-only">Sign out</span>
                </Button>
              </form>

              <Link href="/analyse" className={`ml-1 ${ctaCls}`}>
                Analyse a deal
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className={linkCls}>
                Log in
              </Link>
              <Link href="/#pricing" className={`ml-1 ${ctaCls}`}>
                Start free trial
              </Link>
            </>
          )}
        </div>

        {/* Mobile: the CTA stays visible, the rest folds into the menu */}
        <Link href={user ? "/analyse" : "/signup"} className={`${ctaCls} px-4 md:hidden`}>
          {user ? "Analyse" : "Get started"}
        </Link>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center text-foreground md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-t border-border bg-background px-6 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center justify-between">
              <span className="text-sm text-muted-foreground">Appearance</span>
              <ThemeToggle />
            </div>
            <a
              href="/#features"
              className="flex min-h-11 items-center text-[15px] font-medium text-foreground"
              onClick={() => setMobileOpen(false)}
            >
              Features
            </a>
            <a
              href="/#how-it-works"
              className="flex min-h-11 items-center text-[15px] font-medium text-foreground"
              onClick={() => setMobileOpen(false)}
            >
              How it works
            </a>
            <a
              href="/#pricing"
              className="flex min-h-11 items-center text-[15px] font-medium text-foreground"
              onClick={() => setMobileOpen(false)}
            >
              Pricing
            </a>

            {/* ── Tools expandable section ─────────────────────── */}
            <div>
              <button
                type="button"
                onClick={() => setMobileToolsOpen((v) => !v)}
                aria-expanded={mobileToolsOpen}
                className={`flex min-h-11 w-full items-center justify-between text-[15px] text-foreground ${
                  isToolsActive ? "font-bold" : "font-medium"
                }`}
              >
                <span>Tools</span>
                <ChevronRight
                  className={`size-4 transition-transform duration-200 ${
                    mobileToolsOpen ? "rotate-90" : ""
                  }`}
                />
              </button>
              {mobileToolsOpen && (
                <div className="mb-2 flex flex-col border-l border-border pl-4">
                  {TOOLS.map((t) => (
                    <Link
                      key={t.href}
                      href={t.href}
                      onClick={() => {
                        setMobileToolsOpen(false)
                        setMobileOpen(false)
                      }}
                      className="flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {t.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {user ? (
              <div className="mt-3 flex flex-col gap-3 border-t border-border pt-4">
                <MobileAccountCard user={user} />
                <Button
                  asChild
                  size="lg"
                  className="w-full"
                  onClick={() => setMobileOpen(false)}
                >
                  <Link href="/analyse">Analyse a deal</Link>
                </Button>
                <form action={signOut}>
                  <Button variant="outline" size="lg" className="w-full" type="submit">
                    <LogOut className="size-4" />
                    Sign out
                  </Button>
                </form>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-3 border-t border-border pt-4">
                <Button asChild size="lg" className="w-full">
                  <Link href="/#pricing">Start free trial</Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="w-full">
                  <Link href="/login">Log in</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

// ── Desktop Account popover ──────────────────────────────────────────

function AccountPopover({
  popoverRef,
  user,
  tierId,
  tierLoading,
  onClose,
}: {
  popoverRef: React.RefObject<HTMLDivElement | null>
  user: { email?: string; name?: string }
  tierId: string | null
  tierLoading: boolean
  onClose: () => void
}) {
  const tier = tierMeta(tierId)
  const toneClass: Record<typeof tier.tone, string> = {
    teal:  "border-foreground text-foreground",
    amber: "border-foreground text-foreground",
    muted: "border-border text-muted-foreground",
  }
  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Account"
      className="absolute right-0 top-full z-[1000] mt-2 w-[280px] animate-tools-account-pop rounded-[20px] border border-border bg-popover p-5 dark:rounded-xl dark:shadow-2xl"
    >
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-quiet">
          <User className="size-4 text-foreground" />
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-foreground">
            {user.name || user.email?.split("@")[0] || "Signed in"}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {user.email}
          </span>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-y border-border py-2.5">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          Plan
        </span>
        {tierLoading && tierId === null ? (
          <span className="text-xs text-muted-foreground">Loading…</span>
        ) : (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass[tier.tone]}`}
          >
            {tier.label}
          </span>
        )}
      </div>

      <Link
        href="/account"
        onClick={onClose}
        className="mt-4 flex min-h-11 items-center justify-center rounded-full bg-quiet px-4 text-sm font-semibold text-foreground transition-colors hover:bg-quiet-hover"
      >
        Manage Account
      </Link>
    </div>
  )
}

// ── Mobile Account card (inline in the hamburger menu) ───────────────

function MobileAccountCard({
  user,
}: {
  user: { email?: string; name?: string }
}) {
  const [tierId, setTierId] = useState<string | null>(null)
  useEffect(() => {
    fetch("/api/usage")
      .then((r) => r.json())
      .then((j) => setTierId(j.tier ?? "free"))
      .catch(() => setTierId("free"))
  }, [])
  const tier = tierMeta(tierId)
  const toneClass: Record<typeof tier.tone, string> = {
    teal:  "border-foreground text-foreground",
    amber: "border-foreground text-foreground",
    muted: "border-border text-muted-foreground",
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm">
        <User className="size-3.5 text-foreground" />
        <span className="truncate text-foreground">
          {user.name || user.email}
        </span>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Plan</span>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 font-semibold ${toneClass[tier.tone]}`}
        >
          {tier.label}
        </span>
      </div>
      <Link
        href="/account"
        className="flex min-h-11 items-center text-sm font-semibold text-foreground underline underline-offset-[3px]"
      >
        Manage Account
      </Link>
    </div>
  )
}
