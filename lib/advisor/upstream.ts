/**
 * Flask origin for `/v1/advisor/*`.
 * Same host resolution as the MTD BFF — Next does not own advisor data
 * and does not call a model.
 */

import { analyzerApiUrl } from "@/lib/mtd/config"

export function advisorUpstreamUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const suffix = path.replace(/^\/+/, "")
  return `${analyzerApiUrl(env)}/v1/advisor/${suffix}`
}
