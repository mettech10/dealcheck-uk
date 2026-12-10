"use client"

import { useCredits } from "@/lib/useCredits"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import {
  BadgeCheck,
  ChartColumn,
  ChevronLeft,
  Columns2,
  Compass,
  Landmark,
  Map as MapIcon,
  Percent,
  ReceiptPoundSterling,
  ShieldCheck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import {
  formatCreditsLabel,
  isNavItemActive,
  visiblePrimaryNav,
  SECONDARY_NAV,
  type AppNavItem,
} from "@/lib/app-nav"

/**
 * The rail is a clear glass panel with pill links. The open page's pill takes
 * the page colour and runs to the panel's edge, so it reads as a tab
 * joined to the page. Collapsed, the rail shows icons only.
 */

const ICONS: Record<string, LucideIcon> = {
  "/analyse": ChartColumn,
  "/discovery": Compass,
  "/tools/compliance": ShieldCheck,
  "/tools/licensing-checker": BadgeCheck,
  "/mtd": ReceiptPoundSterling,
  "/tools/personal-vs-ltd": Landmark,
  "/tools/sdlt-calculator": Percent,
  "/tools/portfolio": Wallet,
  "/tools/compare": Columns2,
  "/article4-map": MapIcon,
}

function RailLink({
  item,
  pathname,
  onNavigate,
  collapsed,
  joined,
}: {
  item: AppNavItem
  pathname: string
  onNavigate?: () => void
  collapsed?: boolean
  joined?: boolean
}) {
  const active = isNavItemActive(pathname, item)
  const Icon = ICONS[item.href] ?? ChartColumn

  if (collapsed) {
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={item.label}
        title={item.label}
        className={cn(
          "mx-auto grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-150",
          active
            ? "bg-background text-navy dark:text-foreground"
            : "mz-glass-pill text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
      </Link>
    )
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-11 shrink-0 items-center gap-2.5 pl-1.5 text-[13.5px] transition-colors duration-150",
        active
          ? cn(
              "bg-background pr-4 font-bold text-navy dark:text-foreground",
              joined ? "mz-rail-active -mr-3 rounded-l-full" : "rounded-full",
            )
          : "mz-glass-pill rounded-full pr-3 font-medium text-muted-foreground hover:text-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full",
          active ? "bg-[#081430] text-cta" : "bg-foreground/[0.05] text-foreground/75",
        )}
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <span className="truncate">{item.label}</span>
    </Link>
  )
}

function RailCredits({ collapsed }: { collapsed?: boolean }) {
  const state = useCredits()
  const label = formatCreditsLabel(state)
  if (!label) return null

  if (collapsed) {
    return (
      <Link
        href="/account#credits"
        title={`Credits: ${label}`}
        aria-label={`Credits: ${label}`}
        className="mz-glass-pill mx-auto grid size-11 place-items-center rounded-full text-foreground"
      >
        <Wallet className="size-[18px]" strokeWidth={1.75} aria-hidden />
      </Link>
    )
  }

  return (
    <Link
      href="/account#credits"
      className="mz-glass-pill flex h-11 items-center justify-between rounded-full px-4 text-xs text-muted-foreground"
    >
      <span>Credits</span>
      <strong className="font-semibold tabular-nums text-foreground">{label}</strong>
    </Link>
  )
}

function SectionLabel({ children, collapsed }: { children: string; collapsed?: boolean }) {
  if (collapsed) return <div aria-hidden className="mx-auto my-1.5 h-px w-6 shrink-0 bg-foreground/10" />
  return (
    <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint first:pt-1">
      {children}
    </div>
  )
}

export function AppRail({
  onNavigate,
  onClose,
  collapsed = false,
  onToggleCollapsed,
}: {
  onNavigate?: () => void
  onClose?: () => void
  collapsed?: boolean
  onToggleCollapsed?: () => void
}) {
  const pathname = usePathname() ?? ""
  const primary = visiblePrimaryNav()

  return (
    <div
      data-app-rail
      className="mz-rail-panel flex h-full min-h-0 w-full flex-col text-foreground"
    >
      <div
        className={cn(
          "flex items-center gap-2.5 pb-3 pt-4",
          collapsed ? "flex-col" : "px-4",
        )}
      >
        <Link
          href="/"
          onClick={onNavigate}
          aria-label="Metalyzi home"
          className={cn("flex min-w-0 items-center gap-2.5", !collapsed && "flex-1")}
        >
          <span className="mz-glass-pill grid size-10 shrink-0 place-items-center rounded-full">
            <Image src="/logo-mark-navy.png" alt="" width={28} height={28} className="size-7 object-contain dark:hidden" />
            <Image src="/logo.png" alt="" width={28} height={28} className="hidden size-7 object-contain dark:block" />
          </span>
          {!collapsed && (
            <span className="truncate font-heading text-[17px] font-bold tracking-[-0.02em] text-foreground">
              Metalyzi
            </span>
          )}
        </Link>
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            aria-expanded={!collapsed}
            className="mz-glass-pill grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft
              className={cn("size-4 transition-transform duration-200", collapsed && "rotate-180")}
              aria-hidden
            />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tools menu"
            className="mz-glass-pill grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>

      <nav
        aria-label="Platform tools"
        className={cn(
          "mz-rail-nav flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto py-2",
          collapsed ? "px-0" : "px-3",
        )}
      >
        <SectionLabel collapsed={collapsed}>Platform</SectionLabel>
        {primary.map((item) => (
          <RailLink
            key={item.href}
            item={item}
            pathname={pathname}
            onNavigate={onNavigate}
            collapsed={collapsed}
            joined={!onClose}
          />
        ))}
        <SectionLabel collapsed={collapsed}>More</SectionLabel>
        {SECONDARY_NAV.map((item) => (
          <RailLink
            key={item.href}
            item={item}
            pathname={pathname}
            onNavigate={onNavigate}
            collapsed={collapsed}
            joined={!onClose}
          />
        ))}
      </nav>

      <div className={cn("pb-4 pt-3", !collapsed && "px-3")}>
        <RailCredits collapsed={collapsed} />
        {!collapsed && (
          <div className="px-3 pt-2.5 text-[11.5px] text-faint">UK landlords · deal sourcers</div>
        )}
      </div>
    </div>
  )
}
