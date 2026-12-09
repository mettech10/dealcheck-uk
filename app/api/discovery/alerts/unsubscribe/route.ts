/**
 * Unsubscribe from one saved-search alert (P3-09).
 *
 * GET  ?token=…  → confirmation page with a button (link scanners that
 *                  prefetch GETs can't unsubscribe anyone).
 * POST ?token=…  → unsubscribes. Also the RFC 8058 one-click target named
 *                  in the email's List-Unsubscribe-Post header.
 *
 * The token is an HMAC of the search id, so no login is needed and a token
 * only ever affects its own search.
 */

import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { alertUnsubscribeSecret, verifyUnsubscribeToken } from "@/lib/discovery/alerts"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const page = (title: string, body: string, status = 200) =>
  new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:480px;margin:64px auto;padding:0 16px;color:#111}button{font-size:16px;padding:10px 20px;border-radius:8px;border:1px solid #111;background:#111;color:#fff;cursor:pointer}</style></head>
<body><h1 style="font-size:22px">${title}</h1>${body}</body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  )

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token")
  if (!verifyUnsubscribeToken(token, alertUnsubscribeSecret())) {
    return page("Link not valid", "<p>This unsubscribe link is invalid or has expired. You can turn alerts off in Discovery.</p>", 400)
  }
  const action = `?token=${encodeURIComponent(token ?? "")}`
  return page(
    "Stop these alerts?",
    `<p>You'll stop getting emails for this saved search. The search itself stays in Discovery.</p>
<form method="post" action="${action.replace(/"/g, "&quot;")}"><button type="submit">Unsubscribe</button></form>`,
  )
}

export async function POST(req: Request) {
  const searchId = verifyUnsubscribeToken(new URL(req.url).searchParams.get("token"), alertUnsubscribeSecret())
  if (!searchId) return page("Link not valid", "<p>This unsubscribe link is invalid.</p>", 400)
  const { error } = await createAdminClient()
    .from("discovery_searches")
    .update({ alert_enabled: false, alert_unsubscribed_at: new Date().toISOString() })
    .eq("id", searchId)
  if (error) {
    console.error("[discovery/alerts/unsubscribe] update failed:", error.message)
    return page("Something went wrong", "<p>We couldn't update your alert. Please try again.</p>", 500)
  }
  // Same response for the browser button and RFC 8058 one-click (mail clients ignore the body).
  return page("Unsubscribed", "<p>You won't get any more emails for this saved search.</p>")
}
