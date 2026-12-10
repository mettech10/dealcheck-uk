/**
 * Who is looking at a marketing page, so its calls to action fit:
 *   guest  — not signed in: offer the Pro trial.
 *   member — signed in without Pro: send them to analyse; offer plans
 *            without promising a trial they may already have used.
 *   pro    — Pro or Enterprise (trial included): no trial pitch at all.
 */
import type { TierId } from "@/lib/tiers"

export type Viewer = "guest" | "member" | "pro"

export function viewerFor(signedIn: boolean, tier: TierId | null | undefined): Viewer {
  if (!signedIn) return "guest"
  return tier === "pro" || tier === "enterprise" ? "pro" : "member"
}
