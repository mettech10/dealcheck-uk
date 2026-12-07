/**
 * Deal feedback.
 *
 * Flask mode forwards to POST /v1/feedback. Otherwise the signed-in
 * user's Supabase session inserts public.beta_feedback (RLS). Either
 * path writes rating, comment, strategy and created_at so the weekly
 * reflection agent can read the row.
 */

import { NextResponse } from "next/server"
import { getComplianceAuth } from "@/lib/compliance/session"
import { allowFeedback } from "@/lib/feedback/rate-limit"
import { feedbackBodySchema, feedbackRow } from "@/lib/feedback/schema"
import { engineSource } from "@/lib/engine/flag"
import { ENGINE_UNAVAILABLE_MESSAGE } from "@/lib/engine/messages"
import { analyzerApiUrl } from "@/lib/mtd/config"
import { createClient } from "@/lib/supabase/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "private, no-store" } as const

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE })
}

export async function POST(request: Request) {
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return json({ error: { code: "invalid_body", message: "Feedback could not be read." } }, 400)
  }
  const parsed = feedbackBodySchema.safeParse(payload)
  if (!parsed.success) {
    return json({ error: { code: "invalid_body", message: "Check the rating and comment, then try again." } }, 400)
  }

  if (engineSource() === "flask") {
    let auth
    try {
      auth = await getComplianceAuth(request)
    } catch (err) {
      console.warn("[feedback] auth lookup failed:", err)
      return json({ error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE } }, 503)
    }
    if (auth.status !== "signed_in") {
      return json({ error: { code: "unauthorized", message: "Sign in to send feedback." } }, 401)
    }
    if (!allowFeedback(auth.userId)) {
      return json({ error: { code: "rate_limited", message: "Too many feedback submissions. Try again in a minute." } }, 429)
    }
    try {
      const upstream = await fetch(`${analyzerApiUrl()}/v1/feedback`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({
          targetType: parsed.data.targetType,
          targetId: parsed.data.targetId ?? null,
          rating: parsed.data.rating,
          comment: parsed.data.comment ?? null,
          strategy: parsed.data.strategy ?? null,
          methodologyVersion: parsed.data.methodologyVersion ?? null,
          scoreTotal: parsed.data.scoreTotal ?? null,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      })
      if (upstream.status >= 500) {
        return json({ error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE } }, 503)
      }
      const text = await upstream.text()
      let body: unknown = null
      if (text) {
        try {
          body = JSON.parse(text)
        } catch {
          body = null
        }
      }
      if (!upstream.ok || body == null) {
        return json(
          { error: { code: "request_failed", message: "Feedback could not be saved." } },
          upstream.status || 502,
        )
      }
      return json(body, upstream.status)
    } catch (err) {
      console.warn("[feedback] flask failed:", err)
      return json({ error: { code: "unavailable", message: ENGINE_UNAVAILABLE_MESSAGE } }, 503)
    }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return json({ error: { code: "unauthorized", message: "Sign in to send feedback." } }, 401)
  }
  if (!allowFeedback(user.id)) {
    return json({ error: { code: "rate_limited", message: "Too many feedback submissions. Try again in a minute." } }, 429)
  }

  const row = feedbackRow(user.id, parsed.data)
  const { error } = await supabase.from("beta_feedback").insert(row)
  if (error) {
    console.warn("[feedback] insert failed:", error.message)
    return json({ error: { code: "unavailable", message: "Feedback could not be saved." } }, 503)
  }
  return json({ ok: true }, 201)
}
