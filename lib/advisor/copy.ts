/** Shown on every Advisor reply and on the review card. */
export const ADVISOR_DISCLAIMER =
  "This is not financial, legal or tax advice. The Deal Advisor is a research aid only — check the figures, licensing and tax position with a qualified adviser before you act."

export const ADVISOR_UNAVAILABLE_MESSAGE = "Advisor unavailable"

export const ADVISOR_RATE_LIMIT_MESSAGE =
  "You've reached the Advisor limit on your plan."

/** Pro upgrade. Same destination as the analyse-page plan note. */
export const ADVISOR_UPGRADE_HREF = "/account#credits"

export const ADVISOR_SUGGESTED_PROMPTS = [
  "Is this deal worth it?",
  "What could go wrong?",
  "Does this need an HMO licence?",
] as const

const ADVICE_RE = /not financial, legal or tax advice/i

/** Prefer the Flask disclaimer. Always keep the not-advice line. */
export function disclaimerText(raw: string | null | undefined): string {
  const text = (raw ?? "").trim()
  if (!text) return ADVISOR_DISCLAIMER
  if (ADVICE_RE.test(text)) return text
  return `${text} This is not financial, legal or tax advice.`
}

/** Daily cap from Flask 429 `{ used, limit }`. */
export function advisorUsageLabel(
  used: number | null | undefined,
  limit: number | null | undefined,
): string | null {
  if (typeof used !== "number" || typeof limit !== "number") return null
  if (!Number.isFinite(used) || !Number.isFinite(limit)) return null
  return `${used}/${limit} today`
}

/** Only same-origin paths. External upgrade links are dropped. */
export function safeUpgradeHref(raw: unknown): string {
  if (typeof raw !== "string") return ADVISOR_UPGRADE_HREF
  const href = raw.trim()
  if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/\\")) {
    return ADVISOR_UPGRADE_HREF
  }
  return href
}
