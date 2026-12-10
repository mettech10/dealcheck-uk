"use client"

/**
 * Light/dark theme toggle for the navbar (Feature 1, Section 3).
 *
 * Uses next-themes (wired in app/layout.tsx). `theme` is undefined during
 * SSR / before hydration, so we render a fixed-size placeholder until
 * mounted — this avoids both a hydration mismatch and any icon flash.
 */
import { useEffect, useState } from "react"
import { useTheme } from "next-themes"
import { Moon, Sun } from "lucide-react"

export function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  // Reserve the same footprint before mount so the navbar doesn't shift.
  // One quiet icon button, the same weight as the text links beside it.
  if (!mounted) {
    return <span aria-hidden className="inline-flex size-9" />
  }

  const isDark = (theme === "system" ? resolvedTheme : theme) === "dark"
  const Icon = isDark ? Sun : Moon

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-quiet hover:text-foreground dark:hover:bg-card"
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </button>
  )
}
