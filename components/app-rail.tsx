"use client"

import { useCredits } from "@/lib/useCredits"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  formatCreditsLabel,
  isNavItemActive,
  visiblePrimaryNav,
  SECONDARY_NAV,
  type AppNavItem,
} from "@/lib/app-nav"

function RailDot({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full bg-current",
        active ? "opacity-100 dark:shadow-[0_0_0_3px] dark:shadow-primary/20" : "opacity-[0.55]",
      )}
    />
  )
}

function RailLink({
  item,
  pathname,
  onNavigate,
  muted,
}: {
  item: AppNavItem
  pathname: string
  onNavigate?: () => void
  muted?: boolean
}) {
  const active = isNavItemActive(pathname, item)
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mb-0.5 flex min-h-10 items-center gap-2.5 rounded-full border px-3 py-2 text-[13.5px] font-medium transition-colors dark:rounded-[7px] dark:py-[9px] dark:text-[13px]",
        active
          ? "border-transparent bg-primary font-semibold text-primary-foreground dark:border-primary/25 dark:bg-primary/10 dark:text-primary"
          : cn(
              "border-transparent hover:bg-quiet hover:text-foreground dark:hover:bg-foreground/[0.04]",
              muted ? "text-muted-foreground/80" : "text-muted-foreground",
            ),
      )}
    >
      <RailDot active={active} />
      {item.label}
    </Link>
  )
}

function RailCredits() {
  const state = useCredits()

  const label = formatCreditsLabel(state)
  if (!label) return null

  return (
    <Link
      href="/account#credits"
      className="mb-2 flex min-h-10 items-center justify-between rounded-full bg-quiet px-3.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-quiet-hover dark:rounded-[7px] dark:border dark:border-[#1c222b] dark:bg-[#0e1218]"
    >
      <span>Credits</span>
      <strong className="font-semibold tabular-nums text-foreground dark:text-primary">{label}</strong>
    </Link>
  )
}

export function AppRail({
  onNavigate,
  onClose,
}: {
  onNavigate?: () => void
  onClose?: () => void
}) {
  const pathname = usePathname() ?? ""
  const primary = visiblePrimaryNav()

  return (
    <div
      data-app-rail
      className="flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground dark:bg-[#06090f]"
    >
      <div className="flex items-center gap-2 border-b border-sidebar-border px-4 pb-3.5 pt-[18px] dark:border-[#1c222b]">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex min-w-0 flex-1 items-center gap-2.5"
        >
          <Image
            src="/logo-mark-navy.png"
            alt="Metalyzi"
            width={28}
            height={28}
            className="size-7 rounded-lg object-contain dark:hidden"
          />
          <Image
            src="/logo.png"
            alt=""
            width={28}
            height={28}
            className="hidden size-7 rounded-lg object-contain dark:block"
          />
          <span className="truncate font-heading text-[17px] font-extrabold tracking-[-0.03em] text-foreground">
            Metalyzi
          </span>
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tools menu"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav aria-label="Platform tools" className="min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
        <div className="px-3 pb-1.5 pt-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint dark:font-mono dark:text-[11px] dark:font-medium dark:text-muted-foreground/80">
          Platform
        </div>
        {primary.map((item) => (
          <RailLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
        ))}

        <div className="mt-3 px-3 pb-1.5 pt-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint dark:font-mono dark:text-[11px] dark:font-medium dark:text-muted-foreground/70">
          More
        </div>
        {SECONDARY_NAV.map((item) => (
          <RailLink
            key={item.href}
            item={item}
            pathname={pathname}
            onNavigate={onNavigate}
            muted
          />
        ))}
      </nav>

      <div className="border-t border-sidebar-border px-3.5 pb-4 pt-3 text-xs text-muted-foreground dark:border-[#1c222b]">
        <RailCredits />
        <div>UK landlords · deal sourcers</div>
      </div>
    </div>
  )
}
