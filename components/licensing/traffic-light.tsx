import { cn } from "@/lib/utils"
import type { TrafficLight } from "@/lib/licensing/types"

const TONE: Record<
  TrafficLight,
  { dot: string; text: string; bg: string; border: string; label: string }
> = {
  red: {
    dot: "bg-destructive",
    text: "text-destructive",
    bg: "",
    border: "border-destructive",
    label: "Red",
  },
  amber: {
    dot: "bg-warning",
    text: "text-warning",
    bg: "",
    border: "border-warning",
    label: "Amber",
  },
  green: {
    dot: "bg-success",
    text: "text-success",
    bg: "",
    border: "border-success",
    label: "Green",
  },
  grey: {
    dot: "bg-zinc-400 dark:bg-zinc-500",
    text: "text-muted-foreground",
    bg: "",
    border: "border-border",
    label: "Grey",
  },
}

export function trafficTone(light: TrafficLight) {
  return TONE[light]
}

export function TrafficLightDot({
  light,
  size = "md",
  className,
}: {
  light: TrafficLight
  size?: "sm" | "md"
  className?: string
}) {
  const tone = TONE[light]
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block shrink-0 rounded-full",
        size === "sm" ? "size-2" : "size-2.5",
        tone.dot,
        className,
      )}
    />
  )
}

export function TrafficLightLabel({
  light,
  className,
}: {
  light: TrafficLight
  className?: string
}) {
  const tone = TONE[light]
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        tone.bg,
        tone.border,
        tone.text,
        className,
      )}
    >
      <TrafficLightDot light={light} size="sm" />
      {tone.label}
    </span>
  )
}
