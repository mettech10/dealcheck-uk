"use client"

import { bandFromTotal, scoreColourHex } from "@/lib/score-bands"

interface DealScoreProps {
  score: number
  label?: string
}

/** Hex colour for a score — from the one score scale (lib/score-bands). */
export function getScoreColor(score: number): string {
  return scoreColourHex(score)
}

/** Label for a score — from the one score scale (lib/score-bands). */
export function getScoreLabel(score: number): string {
  return bandFromTotal(score).label
}

export function DealScore({ score, label }: DealScoreProps) {
  const color = getScoreColor(score)
  const displayLabel = label || getScoreLabel(score)

  // Full circle progress ring
  const size = 140
  const strokeWidth = 12
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const progress = (score / 100) * circumference
  const cx = size / 2
  const cy = size / 2

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        style={{ transform: "rotate(-90deg)" }}
        className="absolute inset-0"
      >
        {/* Background track — themed so it stays visible in light mode
            (the score colour stays hardcoded; it's a semantic status hue). */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth={strokeWidth}
        />
        {/* Progress arc */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${progress} ${circumference}`}
          className="transition-all duration-1000 ease-out"
        />
      </svg>

      {/* Centered score text */}
      <div className="absolute flex flex-col items-center leading-none">
        <span className="text-4xl font-bold" style={{ color }}>
          {score}
        </span>
        <span className="mt-1 text-xs text-muted-foreground">/100</span>
      </div>
    </div>
  )
}
