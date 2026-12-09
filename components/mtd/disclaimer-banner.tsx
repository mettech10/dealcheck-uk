import { AlertTriangle } from "lucide-react"
import { MTD_DISCLAIMER, MTD_DISCLAIMER_SHORT } from "@/lib/mtd/disclaimer"
import { cn } from "@/lib/utils"

export function MtdDisclaimerBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-3 border-l-2 border-warning py-1 pl-4",
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="text-sm leading-relaxed text-foreground">
        <span className="font-semibold">Not HMRC submission software. </span>
        <span className="text-muted-foreground">
          {compact ? MTD_DISCLAIMER_SHORT : MTD_DISCLAIMER}
        </span>
      </div>
    </div>
  )
}
