/**
 * Vercel Cron — daily portfolio job (P3-10): mortgage-fix reminder emails
 * and opt-in UK HPI value updates. `?dryRun=1` reports without writing or
 * sending. Auth matches the other cron routes (Bearer CRON_SECRET).
 */

import { NextResponse } from "next/server"
import { runPortfolioJobs } from "@/lib/portfolio/jobs"
import { supabasePortfolioJobStore } from "@/lib/portfolio/jobStore"
import { landRegistryHpi } from "@/lib/portfolio/hpi"
import { sendBrevoEmail, baseTemplate } from "@/lib/brevo-email"

export const runtime = "nodejs"
export const maxDuration = 300
export const dynamic = "force-dynamic"

async function handle(req: Request): Promise<NextResponse> {
  const expected = process.env.CRON_SECRET
  if (expected && (req.headers.get("authorization") ?? "") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1"
  try {
    const summary = await runPortfolioJobs({
      store: supabasePortfolioJobStore(),
      hpi: landRegistryHpi(),
      sendEmail: (to, subject, html) => sendBrevoEmail(to, subject, baseTemplate(html)),
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.metalyzi.co.uk",
      dryRun,
    })
    // Counts only: never echo addresses or emails from a cron response.
    return NextResponse.json({ ok: true, dryRun, ...summary })
  } catch (err) {
    console.error("[cron/portfolio]", err)
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}

export async function GET(req: Request) {
  return handle(req)
}

export async function POST(req: Request) {
  return handle(req)
}
