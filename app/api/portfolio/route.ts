/**
 * /api/portfolio — CRUD endpoints for the Portfolio Tracker tool.
 *
 * Auth-gated (RLS on the table also enforces user isolation as a
 * second layer). All derived fields (gross_yield, net_yield, ltv,
 * equity, monthly_cashflow) are computed server-side on insert /
 * update so the displayed numbers can never drift from the inputs.
 *
 * Tier rules (Section 7):
 *   - Free tier:  hard cap of 3 properties — POST returns 402
 *                 with code `portfolio_cap_reached` when exceeded
 *   - PPA / Pro / Enterprise: unlimited
 */

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { NextResponse } from "next/server"
import { tierFromId } from "@/lib/tiers"
import { portfolioMetrics, portfolioSnapshot, portfolioTotals, type PortfolioFinance } from "@/lib/portfolio-metrics"
import { hpiResetPatch } from "@/lib/portfolio/hpi"
import { PORTFOLIO_UUID_RE } from "@/lib/portfolio/fromAnalysis"

const FREE_PORTFOLIO_CAP = 3

// ── Derived-field calculator ─────────────────────────────────────────

/** Stored derived columns, same definitions as the UI (lib/portfolio-metrics.ts). */
const deriveSnapshot = (f: PortfolioFinance) => portfolioSnapshot(f)

/** Columns only the server writes (reminder + HPI bookkeeping, derived values). */
const SERVER_MANAGED = [
  "user_id", "metrics", "created_at", "updated_at",
  "fix_reminder_sent_for", "value_source", "value_updated_at",
  "hpi_region", "hpi_base_value", "hpi_base_index", "hpi_base_month", "hpi_last_month",
  "gross_yield", "net_yield", "monthly_cashflow", "ltv", "equity", "equity_gain", "equity_gain_percent",
]

/** YYYY-MM-DD or null. */
function dateOrNull(v: unknown): string | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}

// ── GET — list user's portfolio + aggregate stats ────────────────────

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: properties, error } = await supabase
    .from("portfolio_properties")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })

  if (error) {
    console.error("Portfolio fetch error:", error)
    return NextResponse.json({ error: "Failed to fetch portfolio" }, { status: 500 })
  }

  // Recompute from the inputs on read, so rows saved under older
  // definitions still show the current ones. `metrics` and the *_on_cost /
  // *_on_value stats are additive; existing fields keep their names.
  const rows = (properties ?? []).map((p) => ({ ...p, metrics: portfolioMetrics(p) }))
  const t = portfolioTotals(properties ?? [])

  return NextResponse.json({
    properties: rows,
    stats: {
      total_properties: t.totalProperties,
      total_value: t.totalValue,
      total_equity: t.totalEquity,
      total_monthly_gross_income: t.monthlyRent,
      total_monthly_cashflow: t.monthlyCashflow,
      /** @deprecated basis was ambiguous; equals portfolio_gross_yield_on_value. */
      portfolio_gross_yield: t.grossYieldOnValue ?? 0,
      portfolio_gross_yield_on_cost: t.grossYieldOnCost,
      portfolio_gross_yield_on_value: t.grossYieldOnValue,
      avg_ltv: t.ltv ?? 0,
    },
  })
}

// ── POST — add property (with tier cap) ──────────────────────────────

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()

  // Required fields
  for (const k of ["address", "purchase_price", "current_value", "monthly_rent"]) {
    if (body[k] === undefined || body[k] === null || body[k] === "") {
      return NextResponse.json({ error: `${k} is required` }, { status: 400 })
    }
  }

  // Tier cap check (Free = 3, paid tiers unlimited)
  const admin = createAdminClient()
  const { data: tierRow } = await admin.rpc("get_user_tier", { p_user_id: user.id })
  const tierId = (Array.isArray(tierRow) ? tierRow[0]?.tier : tierRow?.tier) ?? "free"
  const tier = tierFromId(tierId)
  if (tier.id === "free") {
    const { count } = await supabase
      .from("portfolio_properties")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
    if ((count ?? 0) >= FREE_PORTFOLIO_CAP) {
      return NextResponse.json(
        {
          error: `Free tier limit reached — Pro unlocks unlimited portfolio tracking. You currently have ${count ?? 0}/${FREE_PORTFOLIO_CAP} properties.`,
          code: "portfolio_cap_reached",
          cap: FREE_PORTFOLIO_CAP,
        },
        { status: 402 },
      )
    }
  }

  const finance: PortfolioFinance = {
    purchase_price: Number(body.purchase_price) || 0,
    current_value: Number(body.current_value) || 0,
    outstanding_mortgage: Number(body.outstanding_mortgage) || 0,
    monthly_rent: Number(body.monthly_rent) || 0,
    monthly_mortgage: Number(body.monthly_mortgage) || 0,
    monthly_expenses: Number(body.monthly_expenses) || 0,
  }
  const derived = deriveSnapshot(finance)

  const insertRow = {
    user_id: user.id,
    nickname: body.nickname || null,
    address: body.address,
    postcode: body.postcode || null,
    property_type: body.property_type || null,
    bedrooms: body.bedrooms ?? null,
    strategy: body.strategy || null,
    purchase_price: finance.purchase_price,
    purchase_date: body.purchase_date || null,
    current_value: finance.current_value,
    outstanding_mortgage: finance.outstanding_mortgage,
    mortgage_rate: body.mortgage_rate ?? null,
    mortgage_type: body.mortgage_type || null,
    monthly_rent: finance.monthly_rent,
    monthly_mortgage: finance.monthly_mortgage,
    monthly_expenses: finance.monthly_expenses,
    number_of_rooms: body.number_of_rooms ?? null,
    rent_per_room: body.rent_per_room ?? null,
    status: body.status || "owned",
    notes: body.notes || null,
    analysis_id: typeof body.analysis_id === "string" && PORTFOLIO_UUID_RE.test(body.analysis_id) ? body.analysis_id : null,
    mortgage_fix_end_date: dateOrNull(body.mortgage_fix_end_date),
    auto_value_update: body.auto_value_update === true,
    value_source: "user",
    ...derived,
  }

  const { data, error } = await supabase
    .from("portfolio_properties")
    .insert(insertRow)
    .select()
    .single()

  if (error) {
    console.error("Portfolio insert error:", error)
    return NextResponse.json({ error: "Failed to add property" }, { status: 500 })
  }
  return NextResponse.json({ property: data }, { status: 201 })
}

// ── PATCH — update property ──────────────────────────────────────────

export async function PATCH(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const { id, ...raw } = body
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 })
  const updates: Record<string, unknown> = { ...raw }
  for (const k of SERVER_MANAGED) delete updates[k]
  if ("mortgage_fix_end_date" in updates) updates.mortgage_fix_end_date = dateOrNull(updates.mortgage_fix_end_date)
  if ("auto_value_update" in updates) updates.auto_value_update = updates.auto_value_update === true

  // Fetch existing to merge for derived recalc
  const { data: existing } = await supabase
    .from("portfolio_properties")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single()
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // A value the user types, or switching auto-update on, becomes the new
  // HPI base: the next run re-baselines instead of overwriting it.
  const valueChanged =
    "current_value" in updates && Number(updates.current_value) !== Number(existing.current_value)
  const autoTurnedOn = updates.auto_value_update === true && existing.auto_value_update !== true
  if (valueChanged || autoTurnedOn) Object.assign(updates, hpiResetPatch())

  const merged = { ...existing, ...updates }
  const finance: PortfolioFinance = {
    purchase_price: Number(merged.purchase_price) || 0,
    current_value: Number(merged.current_value) || 0,
    outstanding_mortgage: Number(merged.outstanding_mortgage) || 0,
    monthly_rent: Number(merged.monthly_rent) || 0,
    monthly_mortgage: Number(merged.monthly_mortgage) || 0,
    monthly_expenses: Number(merged.monthly_expenses) || 0,
  }
  const derived = deriveSnapshot(finance)

  const { data, error } = await supabase
    .from("portfolio_properties")
    .update({ ...updates, ...derived })
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .single()

  if (error) {
    console.error("Portfolio patch error:", error)
    return NextResponse.json({ error: "Failed to update" }, { status: 500 })
  }
  return NextResponse.json({ property: data })
}

// ── DELETE — remove property ────────────────────────────────────────

export async function DELETE(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id")
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 })

  const { error } = await supabase
    .from("portfolio_properties")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)

  if (error) {
    console.error("Portfolio delete error:", error)
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
