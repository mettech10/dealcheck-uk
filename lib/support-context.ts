/**
 * Shared by the analyse page and the chat widget (components/support-agent):
 * the last analysis this tab ran, and a way to open the chat from anywhere.
 */

"use client"

export interface AnalysisContext {
  strategy: string | null
  address: string | null
  postcode: string | null
  purchasePrice: number | null
  dealScore: number | null
  grossYield: number | null
  monthlyCashflow: number | null
  article4Status: string | null
}

let lastAnalysis: AnalysisContext | null = null

/** Called when an analysis finishes, so the assistant can explain it. */
export function setAnalysisContext(ctx: AnalysisContext): void {
  lastAnalysis = ctx
}

export function getLastAnalysisContext(): AnalysisContext | null {
  return lastAnalysis
}

export const OPEN_SUPPORT_EVENT = "metalyzi:open-support"
export type OpenSupportDetail = { mode: "person" | "assistant"; prefill?: string }

/** Open the chat with the Metusa team, optionally with a message ready to send. */
export function openSupportChat(prefill?: string): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent<OpenSupportDetail>(OPEN_SUPPORT_EVENT, { detail: { mode: "person", prefill } }))
}
