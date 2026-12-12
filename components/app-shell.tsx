"use client"

import { useCallback, useEffect, useLayoutEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Menu } from "lucide-react"
import { AppRail, type RailProfileUser } from "@/components/app-rail"
import { useAppShell } from "@/components/app-shell-context"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"

const COLLAPSED_KEY = "mz-rail-collapsed"

/**
 * Left tools rail for signed-in app pages.
 *
 * Desktop (lg+): a floating glass panel that can collapse to icons. Its
 * widths are the --rail-panel and --rail-gutter variables in
 * globals.css, which the footer and beta banner also use. Narrower
 * viewports: the rail is a drawer behind a menu button.
 */
export function SignedInAppShell({ children, profile }: { children: React.ReactNode; profile?: RailProfileUser | null }) {
  const { setActive } = useAppShell()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useLayoutEffect(() => {
    setActive(true)
    let saved = false
    try {
      saved = window.localStorage.getItem(COLLAPSED_KEY) === "1"
    } catch {}
    setCollapsed(saved)
    return () => {
      setActive(false)
      delete document.documentElement.dataset.rail
    }
  }, [setActive])

  useLayoutEffect(() => {
    document.documentElement.dataset.rail = collapsed ? "collapsed" : "open"
  }, [collapsed])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((was) => {
      const next = !was
      try {
        window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0")
      } catch {}
      return next
    })
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  return (
    <>
      <aside
        data-app-rail-aside
        className="fixed bottom-3 left-3 top-3 z-40 hidden w-[var(--rail-panel)] transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex print:hidden"
      >
        <AppRail collapsed={collapsed} onToggleCollapsed={toggleCollapsed} profile={profile} />
      </aside>

      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open tools menu"
        aria-expanded={open}
        data-app-menu
        className="mz-glass-pill fixed left-3 top-3 z-30 inline-flex size-11 items-center justify-center rounded-full text-foreground lg:hidden print:hidden"
      >
        <Menu className="size-4" />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          className="w-[264px] max-w-[264px] gap-0 border-0 bg-transparent p-2 sm:max-w-[264px] [&>button]:hidden"
        >
          <SheetTitle className="sr-only">Platform tools</SheetTitle>
          <SheetDescription className="sr-only">
            Move between Metalyzi tools
          </SheetDescription>
          <AppRail onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} profile={profile} />
        </SheetContent>
      </Sheet>

      <div
        data-app-shell
        className="min-w-0 transition-[padding] duration-200 ease-out motion-reduce:transition-none max-lg:pl-14 lg:pl-[var(--rail-gutter)] print:!pl-0"
      >
        {children}
      </div>
    </>
  )
}
