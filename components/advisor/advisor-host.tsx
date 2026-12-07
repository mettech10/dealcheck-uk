"use client"

import { Sparkles } from "lucide-react"
import { AdvisorPanel } from "@/components/advisor/advisor-panel"
import { AdvisorProvider, useAdvisor } from "@/components/advisor/advisor-context"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"

function AdvisorChrome() {
  const advisor = useAdvisor()
  if (!advisor.enabled) return null

  return (
    <>
      <button
        type="button"
        onClick={() => advisor.openAdvisor()}
        aria-label="Open Deal Advisor"
        className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg print:hidden"
      >
        <Sparkles className="size-4" />
        Advisor
      </button>
      <Sheet open={advisor.open} onOpenChange={(next) => (next ? advisor.openAdvisor() : advisor.closeAdvisor())}>
        <SheetContent
          side="right"
          className="h-full w-full gap-0 overflow-hidden p-0 sm:max-w-[440px] print:hidden"
        >
          <SheetTitle className="sr-only">Deal Advisor</SheetTitle>
          <SheetDescription className="sr-only">
            Chat with the Deal Advisor. This is not financial, legal or tax advice.
          </SheetDescription>
          <AdvisorPanel dealId={advisor.dealId} dealSource={advisor.dealSource} active={advisor.open} />
        </SheetContent>
      </Sheet>
    </>
  )
}

/** Signed-in shell wrapper. The launcher and drawer render only when the flag is on. */
export function AdvisorHost({ children }: { children: React.ReactNode }) {
  return (
    <AdvisorProvider>
      {children}
      <AdvisorChrome />
    </AdvisorProvider>
  )
}
