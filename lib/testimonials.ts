/**
 * Customer testimonials shown on the landing page.
 *
 * Only add an entry when the person really said it and gave written
 * permission to publish it with their name. `consentRef` points at that
 * permission (e.g. a support ticket or signed-email reference). Unverified
 * or invented endorsements break the CMA's rules on fake reviews and the
 * ASA's advertising code, so the component shows nothing until a verified
 * entry exists.
 *
 * Pure module: no React.
 */

export interface Testimonial {
  quote: string
  name: string
  /** e.g. "Portfolio landlord, Leeds". Only what the person agreed to. */
  title: string
  initials: string
  /** True only once the quote and the right to publish it are confirmed. */
  verified: boolean
  /** Where the written permission is kept. Required for display. */
  consentRef: string
}

/** Ships empty on purpose. See the note above before adding entries. */
export const TESTIMONIALS: readonly Testimonial[] = []

/** Entries that may be shown: verified, with a non-empty consent reference. */
export function displayableTestimonials(list: readonly Testimonial[] = TESTIMONIALS): Testimonial[] {
  return list.filter((t) => t.verified === true && typeof t.consentRef === "string" && t.consentRef.trim() !== "")
}
