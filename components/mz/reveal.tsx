"use client"

/**
 * Fade-up on scroll (16px over .7s, cubic-bezier(.22,1,.36,1)).
 *
 * Content is visible by default: the server renders it shown, and only an
 * element that starts below the fold is hidden on mount and faded in when
 * it scrolls into view. Nothing hides under reduced motion or without
 * IntersectionObserver. CSS lives in app/globals.css ([data-reveal]).
 */
import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react"

export function Reveal({
  as,
  className,
  children,
  delay,
  ...rest
}: {
  as?: ElementType
  className?: string
  children?: ReactNode
  /** Stagger in ms. */
  delay?: number
} & Record<string, unknown>) {
  const Tag = (as ?? "div") as ElementType
  const ref = useRef<HTMLElement | null>(null)
  const [state, setState] = useState<"in" | "out">("in")

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") return
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return
    setState("out")
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setState("in")
          io.disconnect()
        }
      },
      { threshold: 0.12 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Tag
      ref={ref}
      data-reveal={state}
      className={className}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      {...rest}
    >
      {children}
    </Tag>
  )
}

/** True once the element has scrolled into view (always true under reduced motion). */
export function useInView<T extends HTMLElement>(threshold = 0.2) {
  const ref = useRef<T | null>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setSeen(true)
          io.disconnect()
        }
      },
      { threshold },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, seen] as const
}
