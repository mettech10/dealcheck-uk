/**
 * Feature flag for the in-app Deal Advisor.
 *
 * Default OFF. The Flask analyzer (`/v1/advisor/*`) is the only advisor
 * backend — this flag only shows the UI and opens the Next proxy.
 * Set NEXT_PUBLIC_ADVISOR_ENABLED=true to turn both on.
 */

export const ADVISOR_FLAG = "advisor"

/** Same-origin BFF. The browser never calls Flask. */
export const ADVISOR_BFF_PREFIX = "/api/advisor"

const ON = new Set(["1", "true", "on", "yes"])

export function isAdvisorEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_ADVISOR_ENABLED
  if (raw == null || raw.trim() === "") return false
  return ON.has(raw.trim().toLowerCase())
}
