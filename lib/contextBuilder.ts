/**
 * Metalyzi Context Builder (Section 4)
 * ====================================
 *
 * Pulls the right slice of accumulated intelligence to inject into an AI call.
 * Returns a MetalyziContext (consumed by the AI gateway's injectContext).
 *
 * Injection gates (per the build's general rules):
 *  - Area intelligence is only included when confidence_level is 'medium' or
 *    'high' (i.e. 10+ deals in the area) — small samples aren't trustworthy.
 *  - The user profile is only included after 3+ analyses.
 *  - Patterns are pre-filtered to confidence >= 0.3, top 3 by frequency.
 *
 * Never throws: every query is wrapped (Promise.allSettled) and any failure
 * just omits that slice, so a context-builder problem can never break the AI
 * call. Uses the service-role admin client (the intelligence tables are
 * service-role only).
 */
import { createAdminClient } from "@/lib/supabase/admin"
import type { MetalyziContext } from "@/lib/aiGateway"
import { getMemory, type MemoryItem } from "@/lib/memory/store"

type Loose = Record<string, unknown>

// Mirrors intelligencePipeline.ts — maps any strategy id to the uppercase
// label the pipeline stores in deal_patterns.strategy / platform_benchmarks.
function strategyLabel(s: string): string | null {
  switch ((s || "").toLowerCase()) {
    case "btl":
      return "BTL"
    case "hmo":
      return "HMO"
    case "brr":
    case "brrrr":
      return "BRRRR"
    case "r2sa":
    case "sa":
      return "SA"
    case "flip":
      return "FLIP"
    case "development":
    case "dev":
      return "DEV"
    default:
      return null
  }
}

function toNum(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return null
}

function toStrArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
}

function memoryPattern(row: MemoryItem): Loose {
  const content = row.content ?? {}
  return {
    description: typeof content.description === "string" ? content.description : row.summary ?? "",
    frequency: content.frequency ?? 1,
    insight: content.insight,
    recommendation: content.recommendation,
  }
}

export async function buildContext(
  postcode: string,
  userId: string,
  strategy: string,
): Promise<MetalyziContext> {
  const district = (postcode || "").split(" ")[0].toUpperCase()
  const area = district.replace(/[0-9]/g, "")
  const label = strategyLabel(strategy)
  const context: MetalyziContext = {}
  if (!district) return context

  const supabase = createAdminClient()

  // memory_items first. An empty or failed read falls back to the old tables
  // so today's prompts keep working before the new table is filled.
  const [areaMem, profileMem, patternMem, benchMem] = await Promise.all([
    getMemory({ scope: "platform", subjectId: district, kind: "area_intelligence" }),
    userId ? getMemory({ scope: "user", subjectId: userId, kind: "profile", userId }) : Promise.resolve([]),
    label ? getMemory({ scope: "platform", subjectId: area, kind: "deal_pattern" }) : Promise.resolve([]),
    getMemory({ scope: "platform", subjectId: "global", kind: "benchmark" }),
  ])

  const [areaRes, profileRes, patternRes, benchRes] = await Promise.allSettled([
    areaMem.length > 0
      ? Promise.resolve({ data: null })
      : supabase.from("area_intelligence").select("*").eq("postcode_district", district).maybeSingle(),
    profileMem.length > 0
      ? Promise.resolve({ data: null })
      : supabase.from("user_investor_profiles").select("*").eq("user_id", userId).maybeSingle(),
    patternMem.length > 0 || !label
      ? Promise.resolve({ data: [] as Loose[] })
      : supabase
          .from("deal_patterns")
          .select("*")
          .eq("postcode_area", area)
          .eq("strategy", label)
          .eq("active", true)
          .gte("confidence", 0.3)
          .order("frequency", { ascending: false })
          .limit(3),
    benchMem.some((row) => row.key === "BTL_gross_yield" || row.key === "HMO_gross_yield")
      ? Promise.resolve({ data: [] as Loose[] })
      : supabase
          .from("platform_benchmarks")
          .select("*")
          .in("metric_name", ["BTL_gross_yield", "HMO_gross_yield"]),
  ])

  // ── Area intelligence (gated by confidence) ──────────────────────────────
  const areaRow = areaMem[0]?.content ?? (areaRes.status === "fulfilled" ? (areaRes.value.data as Loose | null) : null)
  if (areaRow) {
    const d = areaRow as Loose
    const confidence = typeof d.confidence_level === "string" ? d.confidence_level : "low"
    if (confidence === "medium" || confidence === "high") {
      context.areaDeals = {
        dealCount: toNum(d.deal_count) ?? 0,
        medianBtlYield: toNum(d.median_btl_gross_yield),
        medianHmoYield: toNum(d.median_hmo_gross_yield),
        observedVoidRate: toNum(d.avg_void_weeks_entered),
        observedSaOccupancy: null, // not tracked directly on area_intelligence
        dominantStrategy: typeof d.dominant_strategy === "string" ? d.dominant_strategy : null,
      }
    }
  }

  // ── User profile (gated by 3+ analyses) ──────────────────────────────────
  const profileRow =
    profileMem[0]?.content ?? (profileRes.status === "fulfilled" ? (profileRes.value.data as Loose | null) : null)
  if (profileRow) {
    const u = profileRow as Loose
    if ((toNum(u.total_analyses) ?? 0) >= 3) {
      context.userProfile = {
        preferredStrategies: toStrArray(u.preferred_strategies),
        preferredAreas: toStrArray(u.preferred_postcode_areas),
        typicalBudgetMin: toNum(u.typical_budget_min),
        typicalBudgetMax: toNum(u.typical_budget_max),
        riskAppetite: typeof u.risk_appetite === "string" ? u.risk_appetite : "moderate",
        totalAnalyses: toNum(u.total_analyses) ?? 0,
      }
    }
  }

  // ── Relevant patterns ────────────────────────────────────────────────────
  const patternRows: Loose[] =
    patternMem.length > 0
      ? patternMem
          .filter((row) => (row.confidence ?? Number(row.content?.confidence ?? 0)) >= 0.3)
          .sort((a, b) => Number(b.content?.frequency ?? 0) - Number(a.content?.frequency ?? 0))
          .slice(0, 3)
          .map(memoryPattern)
      : patternRes.status === "fulfilled" && Array.isArray(patternRes.value.data)
        ? (patternRes.value.data as Loose[])
        : []
  if (patternRows.length > 0) {
    const rows = patternRows
    if (rows.length > 0) {
      context.relevantPatterns = rows.map((p) => ({
        description: typeof p.description === "string" ? p.description : "",
        frequency: toNum(p.frequency) ?? 1,
        insight: typeof p.insight === "string" ? p.insight : undefined,
        recommendation: typeof p.recommendation === "string" ? p.recommendation : undefined,
      }))
    }
  }

  // ── Platform benchmarks ──────────────────────────────────────────────────
  const memoryBtl = benchMem.find((row) => row.key === "BTL_gross_yield")
  const memoryHmo = benchMem.find((row) => row.key === "HMO_gross_yield")
  const benchRows: Loose[] =
    memoryBtl || memoryHmo
      ? [memoryBtl, memoryHmo].filter((row): row is MemoryItem => !!row).map((row) => ({
          metric_name: row.key,
          metric_value: row.content?.metric_value ?? row.content?.value ?? null,
          sample_size: row.content?.sample_size ?? null,
        }))
      : benchRes.status === "fulfilled" && Array.isArray(benchRes.value.data)
        ? (benchRes.value.data as Loose[])
        : []
  if (benchRows.length > 0) {
    const rows = benchRows
    const btl = rows.find((b) => b.metric_name === "BTL_gross_yield")
    const hmo = rows.find((b) => b.metric_name === "HMO_gross_yield")
    if (btl || hmo) {
      context.platformBenchmarks = {
        nationalBtlYield: btl ? toNum(btl.metric_value) : null,
        nationalHmoYield: hmo ? toNum(hmo.metric_value) : null,
        totalDeals: toNum(btl?.sample_size) ?? toNum(hmo?.sample_size) ?? 0,
        positiveCashflowPct: null, // not yet tracked as a benchmark
      }
    }
  }

  return context
}
