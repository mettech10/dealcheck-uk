"use client"

/**
 * "Share This Deal" modal — generates the branded 1080×1080 PNG from the
 * off-screen DealShareCard and offers native share / download / copy.
 *
 * The card is a visual summary only (no link to the full results); the
 * property photo is pre-blurred before it ever reaches the card so the
 * deal can't be identified and re-sourced. See lib/generateDealCard.ts.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Copy, Check, Share2, Loader2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { DealShareCard } from "./deal-share-card"
import type { ScrapedListing } from "./property-listing-card"
import {
  getAreaLabel,
  getCardMetrics,
  getStrategyLabel,
} from "@/lib/dealCardMetrics"
import {
  blurPropertyImage,
  copyDealCardToClipboard,
  downloadDealCard,
  generateDealCardImage,
} from "@/lib/generateDealCard"
import { scoreDeal } from "@/lib/dealScoring"
import { bandFromTotal } from "@/lib/score-bands"
import { buildScoringInput } from "@/lib/buildScoringInput"
import type {
  BackendResults,
  CalculationResults,
  PropertyFormData,
} from "@/lib/types"

interface DealShareModalProps {
  open: boolean
  onClose: () => void
  data: PropertyFormData
  results: CalculationResults
  backendData?: BackendResults | null
  scrapedListing?: ScrapedListing | null
  referralCode?: string | null
}

export function DealShareModal({
  open,
  onClose,
  data,
  results,
  backendData,
  scrapedListing,
  referralCode,
}: DealShareModalProps) {
  const [blurredImage, setBlurredImage] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [cardBlob, setCardBlob] = useState<Blob | null>(null)
  const [cardUrl, setCardUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  // Fallback share-target list, shown when the device has no native sheet.
  const [showTargets, setShowTargets] = useState(false)
  const runRef = useRef(0)

  const scoreResult = useMemo(
    // Same source as the results headline so the card never disagrees.
    () => backendData?.canonical_score ?? scoreDeal(buildScoringInput(data, results, backendData ?? undefined)),
    [data, results, backendData],
  )
  const strategyLabel = getStrategyLabel(data.investmentType)
  const metrics = useMemo(() => getCardMetrics(data, results), [data, results])
  const areaLabel = getAreaLabel(data.address ?? "", data.postcode ?? "")
  const photoUrl = scrapedListing?.images?.[0] ?? null

  // Generate on open: blur the photo (if any), let the hidden card render
  // with it, then rasterise. runRef guards against overlapping runs when
  // the modal is re-opened quickly.
  useEffect(() => {
    if (!open) return
    const run = ++runRef.current

    ;(async () => {
      setGenerating(true)
      setStatus(null)
      setCardBlob(null)

      const blurred = photoUrl ? await blurPropertyImage(photoUrl) : null
      if (runRef.current !== run) return
      setBlurredImage(blurred)

      // Give React a frame to paint the hidden card with the blurred image.
      await new Promise((r) => setTimeout(r, 400))
      if (runRef.current !== run) return

      const blob = await generateDealCardImage()
      if (runRef.current !== run) return

      if (blob) {
        setCardBlob(blob)
        // Revoke only when REPLACING a url — revoking in the effect cleanup
        // breaks the preview under StrictMode's double-mount, which revokes
        // the url the surviving render is still displaying.
        setCardUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return URL.createObjectURL(blob)
        })
      } else {
        setStatus("Couldn't generate the card — please try again.")
      }
      setGenerating(false)
    })()

    return () => {
      runRef.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, photoUrl])

  const flash = (msg: string) => {
    setStatus(msg)
    setTimeout(() => setStatus(null), 3000)
  }

  const handleDownload = () => {
    if (!cardBlob) return
    downloadDealCard(cardBlob, `metalyzi-${data.investmentType}-deal.png`)
    flash("Downloaded ✓")
  }

  const handleCopy = async () => {
    if (!cardBlob) return
    const ok = await copyDealCardToClipboard(cardBlob)
    if (ok) {
      setCopied(true)
      flash("Copied to clipboard ✓")
      setTimeout(() => setCopied(false), 3000)
    } else {
      flash("Copy not supported in this browser — use Download instead")
    }
  }

  // Link + copy that accompany every share target.
  const shareUrl = `https://metalyzi.co.uk${referralCode ? `?ref=${referralCode}` : ""}`
  const shareText = `I just analysed a property deal on Metalyzi — scored ${scoreResult.total}/100. Analyse yours at ${shareUrl}`
  const shareTitle = `${strategyLabel} Deal Analysis — ${scoreResult.total}/100`

  /**
   * Share targets used when the device has no usable Web Share sheet
   * (i.e. most desktops). These open the real network composer in a new tab,
   * so the button always leads somewhere instead of silently "succeeding".
   * Note: these carry the text + link — the image itself goes via
   * Download / Copy, which we spell out in the panel.
   */
  const webTargets = [
    {
      name: "WhatsApp",
      href: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    },
    {
      name: "X / Twitter",
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`,
    },
    {
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
    },
    {
      name: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
    },
    {
      name: "Email",
      href: `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encodeURIComponent(shareText)}`,
    },
  ]

  const handleShare = async () => {
    if (!cardBlob) return

    const file = new File([cardBlob], "metalyzi-deal.png", { type: "image/png" })
    const payload = { title: shareTitle, text: shareText, files: [file] }

    // Only use the native sheet when this device can genuinely share FILES.
    // navigator.share exists on desktop Chrome but often can't take files,
    // which previously resolved instantly with no picker — the "flat button".
    const canShareFiles =
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare(payload)

    if (navigator.share && canShareFiles) {
      try {
        await navigator.share(payload)
        flash("Shared ✓")
      } catch (err) {
        // User dismissed the sheet — not an error, say nothing.
        if ((err as Error).name === "AbortError") return
        setShowTargets(true)
      }
      return
    }

    // No usable native sheet → show real share options instead.
    setShowTargets(true)
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareText)
      flash("Link copied ✓")
    } catch {
      flash("Couldn't copy the link — use Download or Copy image")
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Share this deal</DialogTitle>
          <DialogDescription>
            Property details are protected — the photo is blurred and only
            the area and key metrics are shown.
          </DialogDescription>
        </DialogHeader>

        {/* Preview */}
        <div className="flex justify-center">
          {generating ? (
            <div className="flex aspect-square w-full max-w-[440px] flex-col items-center justify-center gap-3 rounded-xl border border-border/50 bg-muted/30 text-muted-foreground">
              <Loader2 className="size-8 animate-spin text-primary" />
              <span className="text-sm">Generating card…</span>
            </div>
          ) : cardUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={cardUrl}
              alt="Deal share card preview"
              className="aspect-square w-full max-w-[440px] rounded-xl border border-border/50 object-contain"
            />
          ) : (
            <div className="flex aspect-square w-full max-w-[440px] items-center justify-center rounded-xl border border-border/50 bg-muted/30 text-sm text-muted-foreground">
              Preview unavailable
            </div>
          )}
        </div>

        {status && (
          <p
            className={`rounded-lg border px-3 py-2 text-center text-sm ${
              status.includes("✓")
                ? "border-success/40 bg-success/10 text-success"
                : "border-warning/40 bg-warning/10 text-warning"
            }`}
          >
            {status}
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <Button
            onClick={handleShare}
            disabled={!cardBlob || generating}
            className="w-full gap-2"
          >
            <Share2 className="size-4" />
            Share
          </Button>

          {/* Real share options — shown when the device has no native sheet
              (most desktops), so the Share button always leads somewhere. */}
          {showTargets && (
            <div className="flex flex-col gap-2 rounded-lg border border-border/50 bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">
                Choose where to share. These post the text + link — to include
                the card image, use <span className="font-medium">Download PNG</span> or{" "}
                <span className="font-medium">Copy image</span> and attach it.
              </p>
              <div className="flex flex-wrap gap-2">
                {webTargets.map((t) => (
                  <a
                    key={t.name}
                    href={t.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowTargets(false)}
                    className="rounded-md border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                  >
                    {t.name}
                  </a>
                ))}
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="rounded-md border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                >
                  Copy link
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="outline"
              onClick={handleDownload}
              disabled={!cardBlob || generating}
              className="gap-2"
            >
              <Download className="size-4" />
              Download PNG
            </Button>
            <Button
              variant="outline"
              onClick={handleCopy}
              disabled={!cardBlob || generating}
              className={`gap-2 ${copied ? "border-success/50 text-success" : ""}`}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy image"}
            </Button>
          </div>
          {referralCode && (
            <p className="text-center text-xs text-muted-foreground">
              Your referral code ({referralCode}) is on the card — friends who
              sign up with it are tracked to your account.
            </p>
          )}
        </div>

        {/* Hidden 1080×1080 card the generator rasterises. Rendered
            off-screen (not display:none — html2canvas needs layout). */}
        {open && (
          <div
            aria-hidden
            style={{
              // absolute (not fixed) — html2canvas mis-computes the crop for
              // fixed elements outside the viewport and throws a zero-size
              // createPattern error.
              position: "absolute",
              left: "-12000px",
              top: "0",
              pointerEvents: "none",
            }}
          >
            <DealShareCard
              blurredImageDataUrl={blurredImage}
              propertyType={data.propertyTypeDetail ?? data.propertyType ?? null}
              bedrooms={data.bedrooms ?? null}
              areaLabel={areaLabel}
              strategy={strategyLabel}
              dealScore={scoreResult.total}
              scoreLabel={bandFromTotal(scoreResult.total).label}
              metrics={metrics}
              referralCode={referralCode}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
