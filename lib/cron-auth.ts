/**
 * Fail-closed auth for Vercel cron routes.
 *
 * CRON_SECRET must be set in every environment, including local dev.
 * An unset secret used to allow the request; that branch is gone.
 * Comparison is constant-time so a wrong bearer does not leak the secret.
 */

import { timingSafeEqual } from "node:crypto"

export type CronAuthResult = { ok: true } | { ok: false; status: 401 | 503 }

function constantTimeEqual(presented: string, expected: string): boolean {
  const a = Buffer.from(presented)
  const b = Buffer.from(expected)
  if (a.length !== b.length) {
    // Equal-length compare so a length mismatch still does a hash-time compare.
    timingSafeEqual(b, b)
    return false
  }
  return timingSafeEqual(a, b)
}

export function verifyCronRequest(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): CronAuthResult {
  const expected = env.CRON_SECRET
  if (expected == null || expected.trim() === "") {
    return { ok: false, status: 503 }
  }
  const header = req.headers.get("authorization") ?? ""
  const presented = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : ""
  if (!presented || !constantTimeEqual(presented, expected)) {
    return { ok: false, status: 401 }
  }
  return { ok: true }
}

export function cronAuthBody(result: Extract<CronAuthResult, { ok: false }>): {
  error: "cron_unconfigured" | "unauthorized"
} {
  return { error: result.status === 503 ? "cron_unconfigured" : "unauthorized" }
}
