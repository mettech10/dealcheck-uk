/**
 * Where deal numbers come from.
 *
 * `local` (default) wraps the in-repo calculation and scoring modules.
 * `flask` calls Flask `/v1/engine` through the Next BFF. Anything other
 * than the exact value "flask" stays on the local engine so a typo
 * cannot change live results.
 */

export type EngineSource = "local" | "flask"

export function engineSource(
  env: Record<string, string | undefined> = process.env,
): EngineSource {
  return env.NEXT_PUBLIC_ENGINE_SOURCE?.trim() === "flask" ? "flask" : "local"
}
