"use client"

import { createContext, useCallback, useContext, useMemo, useState } from "react"
import { isAdvisorEnabled } from "@/lib/advisor/flag"

export type AdvisorOpenOptions = { dealId?: string | null }

type AdvisorContextValue = {
  /** True when the signed-in shell mounted the Advisor and the flag is on. */
  enabled: boolean
  open: boolean
  dealId: string | null
  openAdvisor: (opts?: AdvisorOpenOptions) => void
  closeAdvisor: () => void
}

const AdvisorContext = createContext<AdvisorContextValue>({
  enabled: false,
  open: false,
  dealId: null,
  openAdvisor: () => {},
  closeAdvisor: () => {},
})

export function AdvisorProvider({ children }: { children: React.ReactNode }) {
  const enabled = isAdvisorEnabled()
  const [open, setOpen] = useState(false)
  const [dealId, setDealId] = useState<string | null>(null)

  const openAdvisor = useCallback(
    (opts?: AdvisorOpenOptions) => {
      if (!enabled) return
      if (opts && "dealId" in opts) setDealId(opts.dealId ?? null)
      setOpen(true)
    },
    [enabled],
  )

  const closeAdvisor = useCallback(() => setOpen(false), [])

  const value = useMemo(
    () => ({ enabled, open, dealId, openAdvisor, closeAdvisor }),
    [enabled, open, dealId, openAdvisor, closeAdvisor],
  )

  return <AdvisorContext.Provider value={value}>{children}</AdvisorContext.Provider>
}

export function useAdvisor() {
  return useContext(AdvisorContext)
}
