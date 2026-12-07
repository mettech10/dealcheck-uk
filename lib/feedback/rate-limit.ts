const WINDOW_MS = 60_000
const LIMIT = 20
const hits = new Map<string, number[]>()

export function allowFeedback(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS)
  if (recent.length >= LIMIT) {
    hits.set(userId, recent)
    return false
  }
  recent.push(now)
  hits.set(userId, recent)
  return true
}

export function resetFeedbackRateLimit(): void {
  hits.clear()
}
