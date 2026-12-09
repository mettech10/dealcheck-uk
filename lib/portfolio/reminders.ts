/**
 * Portfolio review reminders (P3-10). Pure scheduling.
 *
 * Mortgage fix expiry: one email when the fix end date is 6 months away
 * (or closer). `fix_reminder_sent_for` stores the date we reminded about,
 * so each date fires once; entering a new fix end date re-arms it.
 *
 * Gas safety, EICR and licence dates live in the Compliance Cockpit
 * (/tools/compliance), which already emails T-90 → overdue reminders per
 * portfolio property; they are not duplicated here.
 */

export const FIX_REMINDER_LEAD_MONTHS = 6
/** A fix that ended longer ago than this is history, not a reminder. */
export const FIX_REMINDER_GRACE_DAYS = 30

export interface FixReminderState {
  id: string
  user_id: string
  address: string
  nickname?: string | null
  mortgage_fix_end_date?: string | null
  fix_reminder_sent_for?: string | null
  outstanding_mortgage?: number | string | null
  mortgage_rate?: number | string | null
}

export interface FixReminder {
  propertyId: string
  userId: string
  label: string
  fixEnd: string
  monthsLeft: number
}

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`)

/** Date FIX_REMINDER_LEAD_MONTHS before the fix end, as YYYY-MM-DD. */
export function fixReminderDate(fixEnd: string): string {
  const d = day(fixEnd)
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - FIX_REMINDER_LEAD_MONTHS, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay))
  return target.toISOString().slice(0, 10)
}

/** Whole months from today to the fix end (negative once it has passed). */
export function monthsUntil(fixEnd: string, today: Date): number {
  const d = day(fixEnd)
  const months = (d.getUTCFullYear() - today.getUTCFullYear()) * 12 + (d.getUTCMonth() - today.getUTCMonth())
  return d.getUTCDate() < today.getUTCDate() ? months - 1 : months
}

export function fixReminderDue(p: FixReminderState, today: Date): FixReminder | null {
  const fixEnd = p.mortgage_fix_end_date?.slice(0, 10)
  if (!fixEnd || Number.isNaN(day(fixEnd).getTime())) return null
  if (p.fix_reminder_sent_for?.slice(0, 10) === fixEnd) return null
  const todayIso = today.toISOString().slice(0, 10)
  if (todayIso < fixReminderDate(fixEnd)) return null
  const graceEnd = new Date(day(fixEnd).getTime() + FIX_REMINDER_GRACE_DAYS * 86_400_000)
  if (today > graceEnd) return null
  return {
    propertyId: p.id,
    userId: p.user_id,
    label: p.nickname || p.address,
    fixEnd,
    monthsLeft: Math.max(0, monthsUntil(fixEnd, today)),
  }
}

/** Due reminders grouped by user (one email each). */
export function dueFixReminders(rows: FixReminderState[], today: Date): Map<string, FixReminder[]> {
  const out = new Map<string, FixReminder[]>()
  for (const r of rows) {
    const due = fixReminderDue(r, today)
    if (!due) continue
    const list = out.get(due.userId) ?? []
    list.push(due)
    out.set(due.userId, list)
  }
  for (const list of out.values()) list.sort((a, b) => a.fixEnd.localeCompare(b.fixEnd))
  return out
}

/** Portfolio card badge, e.g. "Fix ends in 4 months". Null when not set or long past. */
export function fixStatusLabel(fixEnd: string | null | undefined, today: Date): { text: string; tone: "info" | "warn" | "danger" } | null {
  if (!fixEnd) return null
  const m = monthsUntil(fixEnd, today)
  if (m < -1) return null
  if (m < 0) return { text: "Fix has ended", tone: "danger" }
  if (m === 0) return { text: "Fix ends this month", tone: "danger" }
  if (m <= FIX_REMINDER_LEAD_MONTHS) return { text: `Fix ends in ${m} month${m === 1 ? "" : "s"}`, tone: "warn" }
  return { text: `Fix ends ${day(fixEnd).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })}`, tone: "info" }
}
