import { AlertTriangle } from "lucide-react"
import { ARV_ASSUMED_BADGE, effectiveArvBasis } from "@/lib/arvBasis"
import type { PropertyFormData } from "@/lib/types"

/** Amber badge shown on BRRRR/Flip results when the ARV is an assumption (P1-11). */
export function ArvAssumedBadge({
  data,
  className = "",
}: {
  data: Pick<PropertyFormData, "arv" | "arvBasis" | "investmentType">
  className?: string
}) {
  if (effectiveArvBasis(data) !== "assumed") return null
  return (
    <div
      role="status"
      data-testid="arv-assumed-badge"
      className={`inline-flex w-fit items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 dark:text-amber-400 ${className}`}
    >
      <AlertTriangle className="size-3.5" aria-hidden />
      {ARV_ASSUMED_BADGE}
    </div>
  )
}
