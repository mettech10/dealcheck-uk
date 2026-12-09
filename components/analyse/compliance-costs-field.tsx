"use client"

/**
 * Pre-let compliance presets (P3-15), England. Tick an item to add its
 * cost to the acquisition cost and capital required. The starting costs
 * are placeholder assumptions (no official price exists): each is
 * editable and labelled "assumption" until changed. Requirements link to
 * the gov.uk guidance they come from.
 */
import { COMPLIANCE_PRESETS, COMPLIANCE_VERIFIED_ON, isAssumedCost } from "@/lib/compliance"

type Item = { id: string; cost: number }

export function ComplianceCostsField({
  value,
  onChange,
}: {
  value: Item[] | undefined
  onChange: (next: Item[]) => void
}) {
  const items = value ?? []
  const byId = new Map(items.map((i) => [i.id, i]))
  const total = items.reduce((s, i) => s + (Number(i.cost) || 0), 0)

  const toggle = (id: string, cost: number, on: boolean) =>
    onChange(on ? [...items.filter((i) => i.id !== id), { id, cost }] : items.filter((i) => i.id !== id))
  const setCost = (id: string, cost: number) =>
    onChange(items.map((i) => (i.id === id ? { ...i, cost: Math.max(0, cost) } : i)))

  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border border-border/50 p-3 sm:col-span-2">
      <legend className="px-1 text-sm font-medium">Pre-let compliance (England) — optional</legend>
      <p className="text-xs text-muted-foreground">
        Tick what you still need before letting. Costs start as <strong>assumptions, not quotes</strong> — replace them with your own.
        Ticked items are added to acquisition cost and capital required.
      </p>
      <ul className="flex flex-col gap-2">
        {COMPLIANCE_PRESETS.map((p) => {
          const item = byId.get(p.id)
          const checked = !!item
          const assumed = item ? isAssumedCost(item) : true
          return (
            <li key={p.id} className="flex flex-col gap-1 rounded-md bg-muted/30 p-2 sm:flex-row sm:items-start sm:justify-between">
              <label className="flex flex-1 items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={checked}
                  onChange={(e) => toggle(p.id, p.assumed_cost, e.target.checked)}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{p.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.requirement}{" "}
                    <a href={p.source_url} target="_blank" rel="noopener noreferrer" className="underline">
                      gov.uk
                    </a>
                  </span>
                </span>
              </label>
              {checked && (
                <div className="flex items-center gap-2 sm:pl-3">
                  <div className="relative w-28">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">£</span>
                    <input
                      type="number"
                      min={0}
                      aria-label={`${p.label} cost`}
                      className="h-8 w-full rounded-md border border-input bg-background pl-5 pr-2 text-sm"
                      value={item!.cost}
                      onChange={(e) => setCost(p.id, Number(e.target.value))}
                    />
                  </div>
                  {assumed && (
                    <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                      assumption
                    </span>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        {total > 0 ? `£${total.toLocaleString("en-GB")} added to costs. ` : ""}Rules checked on gov.uk {COMPLIANCE_VERIFIED_ON}. Wales and Scotland have their own rules and are not covered here.
      </p>
    </fieldset>
  )
}
