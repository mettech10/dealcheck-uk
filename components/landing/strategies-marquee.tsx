/**
 * The six strategies drift past on a slow 32s loop. Edges fade out, hover
 * pauses it, and under reduced motion it is a static row (CSS in
 * app/globals.css: .mz-marquee).
 */
const STRATEGIES = ["BTL", "HMO", "BRRRR", "FLIP", "SA", "DEVELOPMENT"]

export function StrategiesMarquee() {
  // Four copies so the -50% loop never shows a gap on wide screens.
  const items = Array.from({ length: 4 }, (_, k) =>
    STRATEGIES.map((label) => ({ label, dup: k > 0, key: `${k}-${label}` })),
  ).flat()

  return (
    <div className="wrap pb-1 pt-[52px]">
      <p className="text-[13px] font-semibold text-faint">
        All 6 strategies
        <span className="sr-only">: BTL, HMO, BRRRR, Flip, SA, Development</span>
      </p>
      <div className="mz-marquee mt-3.5" aria-hidden>
        <div className="mz-marquee-track">
          {items.map((s) => (
            <span
              key={s.key}
              data-dup={s.dup ? "" : undefined}
              className="font-heading flex-none whitespace-nowrap pr-14 text-[17px] font-bold leading-[1.6] tracking-[-0.01em] text-foreground"
            >
              {s.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
