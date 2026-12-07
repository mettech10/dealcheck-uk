import { z } from "zod"

export const feedbackBodySchema = z.object({
  targetType: z.enum(["analysis", "marketplace_deal", "advisor_message"]),
  targetId: z.string().trim().max(200).nullish(),
  rating: z.enum(["positive", "negative"]),
  comment: z.string().trim().max(1000).nullish(),
  strategy: z.string().trim().max(80).nullish(),
  methodologyVersion: z.string().trim().max(40).nullish(),
  scoreTotal: z.number().finite().nullish(),
})

export type FeedbackBody = z.infer<typeof feedbackBodySchema>

export interface FeedbackRow {
  user_id: string
  rating: "positive" | "negative"
  comment: string | null
  strategy: string | null
  target_type: FeedbackBody["targetType"]
  target_id: string | null
  methodology_version: string | null
  score_total: number | null
  created_at: string
}

export function feedbackRow(userId: string, body: FeedbackBody, now = new Date()): FeedbackRow {
  const comment = body.comment?.trim() ? body.comment.trim() : null
  return {
    user_id: userId,
    rating: body.rating,
    comment,
    strategy: body.strategy?.trim() || null,
    target_type: body.targetType,
    target_id: body.targetId?.trim() || null,
    methodology_version: body.methodologyVersion?.trim() || null,
    score_total: body.scoreTotal ?? null,
    created_at: now.toISOString(),
  }
}
