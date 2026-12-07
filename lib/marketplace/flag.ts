/**
 * Available deals marketplace.
 *
 * The public flag is safe to read in client components (it is inlined, so
 * server render and hydration agree). Server routes also require
 * MARKETPLACE_ENABLED=true. Both default off.
 */

export function isMarketplaceEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NEXT_PUBLIC_MARKETPLACE_ENABLED === "true"
}

export function isMarketplaceServerEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isMarketplaceEnabled(env) && env.MARKETPLACE_ENABLED === "true"
}
