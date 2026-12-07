import { propertyFormSchema } from "./property-form-schema"
import { analyseDeal, analyseLocal, EngineUnavailableError } from "./engine/client"
import { engineSource } from "./engine/flag"
import { ENGINE_UNAVAILABLE_MESSAGE } from "./engine/messages"
import type { EngineAnalysis } from "./engine/types"
import type { CalculationResults, PropertyFormData } from "./types"

function finiteResults(results: CalculationResults): boolean {
  return [results.grossYield, results.monthlyCashFlow, results.sdltAmount, results.totalCapitalRequired].every(Number.isFinite)
}

/** The server accepts assumptions, never caller-supplied calculated totals. */
export function canonicalAnalysis(body: { propertyData?: unknown; calculationResults?: unknown }) {
  const resolved = canonicalFromLocal(body)
  if (!resolved.ok) return { success: false as const, error: resolved.error }
  return {
    success: true as const,
    propertyData: resolved.propertyData,
    calculationResults: resolved.calculationResults,
  }
}

function canonicalFromLocal(body: { propertyData?: unknown }) {
  const parsed = propertyFormSchema.safeParse(body.propertyData)
  if (!parsed.success) return { ok: false as const, error: "Invalid property inputs" }
  const propertyData = parsed.data as PropertyFormData
  if (propertyData.purchasePrice <= 0) return { ok: false as const, error: "purchasePrice must be positive" }
  const calculationResults = analyseLocal(propertyData).results
  if (!finiteResults(calculationResults)) {
    return { ok: false as const, error: "Property inputs cannot produce a valid calculation" }
  }
  return { ok: true as const, propertyData, calculationResults }
}

/**
 * Route used by the analyse API. Local mode matches canonicalAnalysis.
 * Flask mode uses the remote engine and fails closed.
 */
export async function resolveCanonicalAnalysis(body: {
  propertyData?: unknown
  calculationResults?: unknown
}): Promise<
  | {
      success: true
      propertyData: PropertyFormData
      calculationResults: CalculationResults
      analysis: EngineAnalysis
    }
  | { success: false; error: string; status: number }
> {
  if (engineSource() !== "flask") {
    const local = canonicalFromLocal(body)
    if (!local.ok) return { success: false, error: local.error, status: 400 }
    return {
      success: true,
      propertyData: local.propertyData,
      calculationResults: local.calculationResults,
      analysis: analyseLocal(local.propertyData),
    }
  }
  const parsed = propertyFormSchema.safeParse(body.propertyData)
  if (!parsed.success) return { success: false, error: "Invalid property inputs", status: 400 }
  const propertyData = parsed.data as PropertyFormData
  if (propertyData.purchasePrice <= 0) {
    return { success: false, error: "purchasePrice must be positive", status: 400 }
  }
  try {
    const analysis = await analyseDeal(propertyData)
    if (!finiteResults(analysis.results)) {
      return { success: false, error: "Property inputs cannot produce a valid calculation", status: 422 }
    }
    return { success: true, propertyData, calculationResults: analysis.results, analysis }
  } catch (err) {
    const message = err instanceof EngineUnavailableError ? err.message : ENGINE_UNAVAILABLE_MESSAGE
    return { success: false, error: message, status: 503 }
  }
}
