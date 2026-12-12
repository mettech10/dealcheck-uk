import { createHash } from "crypto"
import Anthropic from "@anthropic-ai/sdk"
import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/apiAuth"
import { calculateAll } from "@/lib/calculations"
import { reviewDeal, type ReviewEvidence } from "@/lib/deal-review/checks"
import {
  REVIEW_SYSTEM_PROMPT,
  buildFacts,
  figuresNotInFacts,
  parseWriteUp,
  writeUpText,
  type ReviewWriteUp,
} from "@/lib/deal-review/prompt"
import { createAdminClient } from "@/lib/supabase/admin"
import type { BackendResults, PropertyFormData } from "@/lib/types"

/**
 * POST /api/deal-review  { data, backend?, evidence? }
 *
 * The AI write-up for the results page's Deal review. The figures and the
 * checks are worked out again here from the user's inputs (the client's
 * numbers are never trusted); the model only writes about them.
 *
 * - Off unless DEAL_REVIEW_AI=on (the checks themselves show regardless).
 * - Signed-in users only. Included with the analysis: no credit is used.
 * - Daily limits (deal_review_take): DEAL_REVIEW_DAILY_LIMIT per user
 *   (default 15), DEAL_REVIEW_GLOBAL_DAILY_LIMIT for everyone (default 600).
 * - Same deal, same facts → cached 7 days in scraper_cache, not re-billed.
 * - Every £ and % in the reply must be in the facts, or it is run once
 *   more; if it fails again the page shows "Review not available".
 * - Model: DEAL_REVIEW_MODEL, default claude-sonnet-5-5.
 */

export const runtime = "nodejs"
export const maxDuration = 120

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_BODY = 200_000

const intEnv = (name: string, dflt: number) => {
  const n = Number.parseInt(process.env[name] || "", 10)
  return Number.isFinite(n) && n > 0 ? n : dflt
}

const unavailable = (reason: string, status = 200) =>
  NextResponse.json({ available: false, reason }, { status, headers: { "Cache-Control": "no-store" } })

async function ask(client: Anthropic, model: string, facts: string, note?: string): Promise<string> {
  const response = await client.messages.create({
    model,
    max_tokens: 2000,
    system: REVIEW_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `${facts}${note ? `\n\n${note}` : ""}\n\nWrite the review as JSON.`,
      },
    ],
  })
  const block = response.content.find((b) => b.type === "text")
  return block && block.type === "text" ? block.text : ""
}

export async function POST(request: Request) {
  if (process.env.DEAL_REVIEW_AI !== "on") return unavailable("off")

  const user = await getSessionUser().catch(() => null)
  if (!user) return unavailable("unauthenticated", 401)

  const raw = await request.text()
  if (raw.length > MAX_BODY) return unavailable("too_large", 413)
  let body: { data?: unknown; backend?: unknown; evidence?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return unavailable("bad_body", 400)
  }
  const data = body.data as PropertyFormData | undefined
  if (!data || typeof data !== "object" || typeof data.investmentType !== "string") {
    return unavailable("bad_body", 400)
  }

  let facts: string
  try {
    const results = calculateAll(data)
    const evidence: ReviewEvidence = {}
    const ev = (body.evidence ?? {}) as ReviewEvidence
    const amounts = <T extends string>(list: unknown, key: T) =>
      Array.isArray(list)
        ? (list as Record<string, unknown>[])
            .filter((x) => x && typeof x[key] === "number" && Number.isFinite(x[key] as number) && (x[key] as number) > 0)
            .slice(0, 60)
            .map((x) => ({ [key]: x[key] as number, source: String(x.source ?? "").slice(0, 40) }) as Record<T, number> & { source: string })
        : undefined
    evidence.roomRents = amounts(ev.roomRents, "monthlyRent")
    evidence.wholeRents = amounts(ev.wholeRents, "monthlyRent")
    evidence.soldPrices = amounts(ev.soldPrices, "price")
    if (typeof ev.soldAverage === "number" && Number.isFinite(ev.soldAverage) && ev.soldAverage > 0) {
      evidence.soldAverage = ev.soldAverage
    }
    const review = reviewDeal(data, results, (body.backend as BackendResults | null) ?? null, evidence)
    facts = buildFacts(data, results, review)
  } catch {
    return unavailable("bad_deal", 400)
  }

  const supabase = (() => {
    try {
      return createAdminClient()
    } catch {
      return null
    }
  })()
  if (!supabase) return unavailable("usage_unavailable", 503)

  const model = process.env.DEAL_REVIEW_MODEL || "claude-sonnet-5-5"
  const cacheKey = `deal-review:${createHash("sha256").update(`${model}\n${facts}`).digest("hex")}`

  const { data: cached } = await supabase
    .from("scraper_cache")
    .select("data, created_at")
    .eq("cache_key", cacheKey)
    .maybeSingle()
  if (cached?.data && Date.now() - new Date(cached.created_at).getTime() < CACHE_TTL_MS) {
    return NextResponse.json({ available: true, review: cached.data as ReviewWriteUp, cached: true })
  }

  const { data: take, error: takeError } = await supabase.rpc("deal_review_take", {
    p_user: user.id,
    p_user_limit: intEnv("DEAL_REVIEW_DAILY_LIMIT", 15),
    p_global_limit: intEnv("DEAL_REVIEW_GLOBAL_DAILY_LIMIT", 600),
  })
  if (takeError) return unavailable("usage_unavailable", 503)
  const row = (Array.isArray(take) ? take[0] : take) as { allowed?: boolean; reason?: string } | undefined
  if (!row?.allowed) return unavailable(row?.reason === "global_limit" ? "busy_today" : "limit_reached", 429)

  try {
    const client = new Anthropic()
    let note: string | undefined
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await ask(client, model, facts, note)
      const writeUp = parseWriteUp(reply)
      if (!writeUp) {
        note = "Your last reply was not valid JSON in the shape asked for. Reply with the JSON only."
        continue
      }
      const bad = figuresNotInFacts(writeUpText(writeUp), facts)
      if (bad.length === 0) {
        await supabase.from("scraper_cache").upsert(
          { cache_key: cacheKey, data: writeUp, source: "deal-review", created_at: new Date().toISOString() },
          { onConflict: "cache_key" },
        )
        return NextResponse.json({ available: true, review: writeUp })
      }
      console.warn(`[deal-review] figures not in facts (attempt ${attempt + 1}):`, bad.slice(0, 8))
      note = `Your last reply used figures that are not in the facts: ${bad.slice(0, 8).join(", ")}. Use only figures exactly as written in the facts.`
    }
    return unavailable("figures_mismatch")
  } catch (e) {
    console.error("[deal-review] model call failed:", e instanceof Error ? e.message : e)
    return unavailable("model_error", 502)
  }
}
