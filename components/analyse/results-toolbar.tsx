"use client"

/**
 * Results actions: three buttons only, in one row (stacked on phones).
 *
 *   New Analysis          — ghost, least prominent
 *   Save Deal       [▾]   — menu: Share Deal
 *   Download Deal Package [▾] — primary; menu: Deal Package (PDF),
 *                              save this page as PDF, share the package
 *
 * Presentation only: the page owns every handler and access rule.
 */

import { ArrowLeft, Bookmark, ChevronDown, FileDown, Loader2, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export interface ToolbarAction {
  onClick: () => void
  label: string
  /** Locked actions stay clickable (they open the upgrade modal). */
  locked?: boolean
  disabled?: boolean
}

export function ResultsToolbar({
  onNewAnalysis,
  save,
  onShareDeal,
  onDownloadPackage,
  pagePdf,
  onSharePackage,
  pdfBusy,
  sharingPackage,
}: {
  onNewAnalysis: () => void
  /** null → no Save Deal button yet (analysis still running). */
  save: ToolbarAction | null
  /** null → no results to share or download yet. */
  onShareDeal: (() => void) | null
  onDownloadPackage: (() => void) | null
  pagePdf: ToolbarAction | null
  onSharePackage: (() => void) | null
  pdfBusy: boolean
  sharingPackage: boolean
}) {
  return (
    <div className="flex flex-col gap-2.5 min-[541px]:flex-row min-[541px]:flex-wrap min-[541px]:items-center">
      <Button variant="ghost" size="lg" onClick={onNewAnalysis} className="justify-center">
        <ArrowLeft className="size-3.5" />
        New Analysis
      </Button>

      {save && (
        <div className="flex">
          <Button
            variant="outline"
            size="lg"
            disabled={save.disabled}
            onClick={save.onClick}
            className={`flex-1 gap-1.5 ${onShareDeal ? "rounded-r-none" : ""} ${
              save.locked ? "text-muted-foreground" : ""
            }`}
          >
            <Bookmark className="size-3.5" />
            {save.label}
          </Button>
          {onShareDeal && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="lg"
                  aria-label="More save and share options"
                  className="-ml-px rounded-l-none px-3"
                >
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onShareDeal}>
                  <Share2 className="size-3.5" />
                  Share Deal
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      {/* Deal Package — the branded PDF report. Server enforces the tier
          gate; 401/403 opens the upgrade modal. */}
      {onDownloadPackage && (
        <div className="flex">
          <Button
            size="lg"
            disabled={pdfBusy}
            onClick={onDownloadPackage}
            className="flex-1 gap-1.5 rounded-r-none"
          >
            {pdfBusy ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {sharingPackage ? "Preparing PDF…" : "Generating PDF…"}
              </>
            ) : (
              <>
                <FileDown className="size-3.5" />
                Download Deal Package
              </>
            )}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="lg"
                disabled={pdfBusy}
                aria-label="More download options"
                className="-ml-px rounded-l-none border-l border-black/10 px-3"
              >
                <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onDownloadPackage}>
                <FileDown className="size-3.5" />
                Download Deal Package (PDF)
              </DropdownMenuItem>
              {pagePdf && (
                <DropdownMenuItem onSelect={pagePdf.onClick}>
                  <FileDown className="size-3.5" />
                  {pagePdf.label}
                </DropdownMenuItem>
              )}
              {onSharePackage && (
                <DropdownMenuItem onSelect={onSharePackage}>
                  <Share2 className="size-3.5" />
                  Share Deal Package
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  )
}
