"use client"

/**
 * Score pieces shared by the home page and the result page.
 *
 *   CountUp    the number counts up from 0 once it is in view
 *   ScoreRing  the ring sweeps in over 1.5s, the score counts up inside
 *
 * Both honour prefers-reduced-motion (final value, no movement).
 */
import { useEffect, useState } from "react"
import { useInView } from "@/components/mz/reveal"

const EASE = (t: number) => 1 - Math.pow(1 - t, 4)

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  )
}

export function CountUp({
  value,
  duration = 1100,
  delay = 200,
  className,
}: {
  value: number
  duration?: number
  delay?: number
  className?: string
}) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.3)
  const [shown, setShown] = useState(value)

  useEffect(() => {
    if (!seen || prefersReducedMotion()) {
      setShown(value)
      return
    }
    let raf = 0
    let start = 0
    setShown(0)
    const timer = window.setTimeout(() => {
      const tick = (now: number) => {
        if (!start) start = now
        const t = Math.min(1, (now - start) / duration)
        setShown(Math.round(EASE(t) * value))
        if (t < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }, delay)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [seen, value, duration, delay])

  return (
    <span ref={ref} className={className}>
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  )
}

export function ScoreRing({
  score,
  size = 128,
  stroke = 10,
  caption = "out of 100",
  tone = "light",
  accent,
}: {
  score: number
  size?: number
  stroke?: number
  caption?: string
  /** "light" on the page, "band" on a dark band. */
  tone?: "light" | "band"
  /** Optional colour for the sweeping arc only (the number stays as it is). */
  accent?: string
}) {
  const [ref, seen] = useInView<HTMLDivElement>(0.3)
  const r = (size - stroke) / 2 - 4
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, score)) / 100
  const offset = seen ? c * (1 - pct) : c
  const track = tone === "band" ? "var(--band-track)" : "var(--track)"
  const ink = accent ?? (tone === "band" ? "var(--band-foreground)" : "var(--foreground)")
  const sub = tone === "band" ? "text-band-muted" : "text-muted-foreground"

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Deal score ${score} out of 100`}
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: track }} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          style={{
            stroke: ink,
            strokeDasharray: c,
            strokeDashoffset: offset,
            transition: "stroke-dashoffset 1.5s cubic-bezier(.22,1,.36,1) .15s",
          }}
          className="motion-reduce:!transition-none"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <b className="font-heading num leading-none font-extrabold tracking-[-0.03em]" style={{ fontSize: size * 0.27 }}>
          <CountUp value={score} delay={300} duration={1200} />
        </b>
        {caption && <span className={`mt-1 text-[11.5px] ${sub}`}>{caption}</span>}
      </div>
    </div>
  )
}
