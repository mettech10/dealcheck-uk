/**
 * Asks Flask to publish marketplace deals. Runs only when
 * MARKETPLACE_ENABLED=true. If the secret is unset or Flask cannot be
 * reached, the run records "skipped: backend unavailable" and does not throw.
 */

import { analyzerApiUrl } from "@/lib/mtd/config"
import { BaseAgent, type AgentResult } from "./BaseAgent"

const SKIPPED = "skipped: backend unavailable"

export class MarketplacePublishAgent extends BaseAgent {
  constructor() {
    super("MarketplacePublishAgent", "0 6 * * *")
  }

  async execute(): Promise<AgentResult> {
    if (process.env.MARKETPLACE_ENABLED !== "true") {
      return { itemsProcessed: 0, insights: ["skipped: marketplace disabled"] }
    }
    const secret = process.env.INTERNAL_CRON_SECRET?.trim()
    if (!secret) {
      return { itemsProcessed: 0, insights: [SKIPPED], error: SKIPPED }
    }
    try {
      const res = await fetch(`${analyzerApiUrl()}/v1/internal/marketplace/publish`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Cron-Secret": secret,
        },
        body: "{}",
        signal: AbortSignal.timeout(60_000),
      })
      if (!res.ok) {
        return { itemsProcessed: 0, insights: [SKIPPED], error: SKIPPED }
      }
      const body = (await res.json().catch(() => ({}))) as {
        considered?: unknown
        published?: unknown
        held?: unknown
      }
      const published = Number(body.published ?? 0)
      const held = Number(body.held ?? 0)
      const considered = Number(body.considered ?? 0)
      return {
        itemsProcessed: Number.isFinite(published) ? published : 0,
        insights: [`Marketplace publish considered ${considered}, published ${published}, held ${held}.`],
      }
    } catch {
      return { itemsProcessed: 0, insights: [SKIPPED], error: SKIPPED }
    }
  }
}
