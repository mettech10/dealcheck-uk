"use client"

/**
 * Hero product sequence: the Metalyzi journey, animated.
 *
 *   1. paste a listing URL   (4.2s)
 *   2. the listing is read   (3s)
 *   3. the numbers run       (3.2s)
 *   4. the result shows      (7s)
 *
 * Flat white frame, navy ticks, a teal Analyse button, no glow. DOM +
 * Framer Motion (already a dependency): text stays crisp and the result
 * scene is the real <AnalysisPreviewBody />, so the animation can never
 * drift from the thing it advertises.
 *
 * Respectful by default:
 *   • prefers-reduced-motion → the static result, no animation at all
 *   • pauses while scrolled out of view (IntersectionObserver)
 *   • the frame animates its height between scenes, so the page never jumps
 */
import { useEffect, useRef, useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import {
  AnalysisPreview,
  AnalysisPreviewBody,
  PreviewChrome,
  SampleNote,
} from "@/components/landing/analysis-preview"
import { formatCurrency } from "@/lib/calculations"
import { SAMPLE_INPUTS, SAMPLE_SHORT } from "@/lib/landing-sample"

const LISTING_URL = "rightmove.co.uk/properties/149284021"

/** Scene order and how long each one holds, in ms. */
const SCENES = [
  { key: "paste", ms: 4200, label: "Paste a listing" },
  { key: "extract", ms: 3000, label: "Listing read" },
  { key: "analysing", ms: 3200, label: "Running the numbers" },
  { key: "result", ms: 7000, label: "Result" },
] as const

type SceneKey = (typeof SCENES)[number]["key"]

/** Fields the extractor pulls off the listing, revealed in order. */
const EXTRACTED = [
  { label: "Address", value: SAMPLE_SHORT },
  { label: "Asking price", value: formatCurrency(SAMPLE_INPUTS.purchasePrice) },
  { label: "Bedrooms", value: String(SAMPLE_INPUTS.bedrooms) },
  { label: "Property type", value: "Terraced" },
  { label: "Strategy", value: "BRRRR" },
]

/** What the engine works through: mirrors the real analysis order. */
const STEPS = [
  "Stamp duty & purchase costs",
  "Rental yield vs area median",
  "Monthly cash flow & ROI",
  "Sold comparables",
  "AI deal review",
]

const EASE = [0.22, 1, 0.36, 1] as const

/** Navy tick in a faint navy circle; pops in. */
function Tick({ delay }: { delay: number }) {
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ delay, duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
      className="inline-grid size-[18px] flex-none place-items-center rounded-full bg-foreground/[0.08]"
      aria-hidden
    >
      <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-foreground">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </motion.span>
  )
}

/** Lead-in scenes share one shape: step label, title, content. */
function Lead({ step, title, sub, children }: { step: number; title: React.ReactNode; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[440px] items-center px-6 py-7">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="w-full max-w-[560px]"
      >
        <small className="eyebrow block">Step {step}</small>
        <h3 className="mt-2 flex items-center gap-2.5 text-[22px] font-bold leading-tight tracking-[-0.02em] text-foreground">
          {title}
        </h3>
        {sub && <p className="mt-1.5 text-[14.5px] text-muted-foreground">{sub}</p>}
        {children}
      </motion.div>
    </div>
  )
}

/** Types a string out character by character, with a blinking caret. */
function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    let i = 0
    const start = setTimeout(() => {
      const id = setInterval(() => {
        i += 1
        setN(i)
        if (i >= text.length) clearInterval(id)
      }, 36)
    }, 900)
    return () => clearTimeout(start)
  }, [text])
  return (
    <span className="whitespace-nowrap text-foreground">
      {text.slice(0, n)}
      <motion.span
        aria-hidden
        animate={{ opacity: [1, 1, 0, 0] }}
        transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
        className="ml-px inline-block w-[1.5px] bg-foreground"
        style={{ height: "1.1em", verticalAlign: "-0.2em" }}
      />
    </span>
  )
}

/** Scene 1: the cursor arrives, the listing URL is pasted, Analyse pressed. */
function PasteScene() {
  return (
    <Lead step={1} title="Paste any property listing" sub="Paste a listing link and we read it for you.">
      <div className="relative mt-[26px]">
        <motion.div
          initial={{ borderColor: "var(--input)" }}
          animate={{ borderColor: "var(--foreground)" }}
          transition={{ delay: 0.7, duration: 0.3 }}
          className="flex h-12 items-center gap-1.5 overflow-hidden rounded-xl border bg-surface-2 px-4 font-mono text-[13px]"
        >
          <span className="flex-none text-faint">https://</span>
          <Typewriter text={LISTING_URL} />
        </motion.div>

        <motion.span
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.1, duration: 0.4, ease: EASE }}
          className="mt-4 inline-block"
        >
          <motion.span
            animate={{ scale: [1, 1, 0.95, 1] }}
            transition={{ duration: 3.1, times: [0, 0.86, 0.92, 1], ease: EASE }}
            className="inline-flex h-11 items-center rounded-full bg-cta px-[22px] text-sm font-bold text-cta-foreground"
          >
            Analyse Deal
          </motion.span>
        </motion.span>

        {/* Cursor: drifts to the field, then down to the button. */}
        <motion.svg
          aria-hidden
          viewBox="0 0 24 24"
          width="22"
          height="22"
          className="pointer-events-none absolute left-0 top-0"
          style={{ fill: "var(--foreground)", stroke: "#FFFFFF", strokeWidth: 1.2, strokeLinejoin: "round" }}
          initial={{ x: 440, y: 120, opacity: 0 }}
          animate={{
            x: [440, 210, 210, 78, 78, 78],
            y: [120, 20, 20, 82, 82, 82],
            opacity: [0, 1, 1, 1, 1, 1],
            scale: [1, 1, 1, 1, 0.82, 1],
          }}
          transition={{ duration: 3.1, times: [0, 0.2, 0.62, 0.84, 0.9, 1], ease: EASE }}
        >
          <path d="M4 3l15 7.5-6.5 1.8L10 19z" />
        </motion.svg>
      </div>
    </Lead>
  )
}

/** Scene 2: the listing is read and the form fills itself in. */
function ExtractScene() {
  return (
    <Lead step={2} title="Listing read automatically" sub="No forms to fill in by hand.">
      <div className="mt-[22px] border-t border-border">
        {EXTRACTED.map((f, i) => (
          <motion.div
            key={f.label}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.15 + i * 0.3, duration: 0.3 }}
            className="flex items-center justify-between gap-4 border-b border-border py-[11px] text-[13.5px]"
          >
            <span className="text-muted-foreground">{f.label}</span>
            <motion.b
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.25 + i * 0.3, duration: 0.35, ease: EASE }}
              className="flex items-center gap-2 text-right font-semibold text-foreground"
            >
              {f.value}
              <Tick delay={0.4 + i * 0.3} />
            </motion.b>
          </motion.div>
        ))}
      </div>
    </Lead>
  )
}

/** Scene 3: the engines run. */
function AnalysingScene() {
  return (
    <Lead
      step={3}
      title={
        <>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden className="animate-spin" style={{ animationDuration: "0.9s" }}>
            <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="30 14" />
          </svg>
          Running the numbers
        </>
      }
    >
      <div className="mt-[22px] h-1 overflow-hidden rounded-full bg-track">
        <motion.i
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 2.6, ease: "easeInOut" }}
          className="block h-full origin-left rounded-full bg-foreground"
        />
      </div>
      <div className="mt-[18px] grid gap-[11px]">
        {STEPS.map((s, i) => (
          <motion.div
            key={s}
            initial={{ opacity: 0.35 }}
            animate={{ opacity: 1 }}
            transition={{ delay: i * 0.45, duration: 0.3 }}
            className="flex items-center gap-2.5 text-sm text-muted-foreground"
          >
            <Tick delay={0.25 + i * 0.45} />
            <span>{s}</span>
          </motion.div>
        ))}
      </div>
    </Lead>
  )
}

/** Scene 4: the real result body. */
function ResultScene() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
      className="min-h-[440px]"
    >
      <AnalysisPreviewBody />
    </motion.div>
  )
}

export function AnalysisSequence() {
  const reduceMotion = useReducedMotion()
  const [i, setI] = useState(0)
  const [visible, setVisible] = useState(true)
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageHeight, setStageHeight] = useState<number | "auto">("auto")

  // Pause the loop while it's off screen.
  useEffect(() => {
    const el = hostRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const ob = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
      threshold: 0.15,
    })
    ob.observe(el)
    return () => ob.disconnect()
  }, [reduceMotion])

  // Track the active scene's height so the frame animates between sizes.
  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const sync = () => setStageHeight(el.offsetHeight)
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [reduceMotion])

  useEffect(() => {
    if (reduceMotion || !visible) return
    const id = setTimeout(() => setI((n) => (n + 1) % SCENES.length), SCENES[i].ms)
    return () => clearTimeout(id)
  }, [i, visible, reduceMotion])

  // Someone who asked for less motion gets the destination, not the journey.
  if (reduceMotion) {
    return (
      <div>
        <AnalysisPreview />
        <SampleNote className="mt-3" />
      </div>
    )
  }

  const scene: SceneKey = SCENES[i].key

  return (
    <div ref={hostRef} className="w-full text-left">
      <motion.div
        initial={{ opacity: 0, y: 30, rotateX: 6 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ duration: 0.9, ease: EASE }}
        style={{ transformPerspective: 1600 }}
        className="bg-surface"
      >
        <PreviewChrome />
        <motion.div
          animate={{ height: stageHeight }}
          transition={{ duration: 0.45, ease: EASE }}
          style={{ overflow: "hidden" }}
          aria-live="off"
        >
          <div ref={stageRef}>
            {/* Keyed plain motion.div (not AnimatePresence): React swaps the
                scene outright and fades the new one in. */}
            <motion.div
              key={scene}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, ease: "easeInOut" }}
            >
              {scene === "paste" && <PasteScene />}
              {scene === "extract" && <ExtractScene />}
              {scene === "analysing" && <AnalysingScene />}
              {scene === "result" && <ResultScene />}
            </motion.div>
          </div>
        </motion.div>
      </motion.div>

      {/* Step dots: orientation, and they make the loop feel intentional. */}
      <div className="mt-3.5 flex gap-0.5" role="group" aria-label="Hero animation steps">
        {SCENES.map((s, n) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setI(n)}
            aria-label={`Show step ${n + 1}: ${s.label}`}
            aria-current={n === i}
            className="group inline-flex min-h-6 min-w-6 items-center px-1"
          >
            <span
              className={`block h-1.5 rounded-full transition-[width,background-color] duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
                n === i ? "w-7 bg-foreground" : "w-1.5 bg-foreground/25 group-hover:bg-foreground/50"
              }`}
            />
          </button>
        ))}
      </div>
      <SampleNote className="mt-2" />
    </div>
  )
}
