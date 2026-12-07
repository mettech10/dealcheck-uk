/**
 * Flask origin for `/v1/engine/*`.
 * Same host resolution as the advisor BFF. The browser calls
 * `/api/engine/*`; this module is the server-side target.
 */

import { analyzerApiUrl } from "@/lib/mtd/config"

export function engineUpstreamUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const suffix = path.replace(/^\/+/, "")
  return `${analyzerApiUrl(env)}/v1/engine/${suffix}`
}
