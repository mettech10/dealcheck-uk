/**
 * Pro free trial rules (Dec 2026 pricing: no Free plan).
 *
 * - New users: 14-day Pro trial through Stripe Checkout. Card taken up
 *   front; Stripe charges at the end unless they cancel.
 * - Users who signed up before LAUNCH_CUTOFF (the old Free plan): 14 days
 *   of access with no card, ending GRACE_ENDS (enforced in the
 *   get_user_tier RPC). If they subscribe during that window, the Stripe
 *   trial runs to GRACE_ENDS so they aren't charged early or twice-trialled.
 * - Anyone who has had a Stripe subscription before gets no new trial.
 *
 * Pure: no I/O. Dates are UTC; London is on GMT in December, so these
 * are midnight UK time.
 */

export const TRIAL_DAYS = 14

/** Accounts created before this are existing Free-plan users. */
export const LAUNCH_CUTOFF = new Date("2026-12-11T00:00:00Z")

/** Their no-card access ends at the start of 25 Dec 2026 (UK). */
export const GRACE_ENDS = new Date("2026-12-25T00:00:00Z")

/** Stripe refuses a trial_end less than 48 hours away. */
const STRIPE_MIN_TRIAL_MS = 48 * 60 * 60 * 1000 + 60 * 1000

export type CheckoutTrial =
  | { kind: "none" }
  | { kind: "days"; days: number }
  | { kind: "until"; end: Date }

export function isLegacyFreeUser(userCreatedAt: Date | string | null | undefined): boolean {
  if (!userCreatedAt) return false
  const d = new Date(userCreatedAt)
  return !Number.isNaN(d.getTime()) && d < LAUNCH_CUTOFF
}

/** Is a legacy Free user still inside their no-card 14 days? */
export function inLaunchGrace(userCreatedAt: Date | string | null | undefined, now = new Date()): boolean {
  return isLegacyFreeUser(userCreatedAt) && now < GRACE_ENDS
}

/** What trial, if any, a Pro checkout should carry. */
export function trialForCheckout(params: {
  userCreatedAt: Date | string | null | undefined
  hadSubscriptionBefore: boolean
  now?: Date
}): CheckoutTrial {
  const now = params.now ?? new Date()
  if (params.hadSubscriptionBefore) return { kind: "none" }
  if (isLegacyFreeUser(params.userCreatedAt)) {
    if (now >= GRACE_ENDS) return { kind: "none" }
    const earliest = new Date(now.getTime() + STRIPE_MIN_TRIAL_MS)
    return { kind: "until", end: GRACE_ENDS > earliest ? GRACE_ENDS : earliest }
  }
  return { kind: "days", days: TRIAL_DAYS }
}

/** "24 December 2026" — UK long date for emails and banners. */
export function ukDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })
}
