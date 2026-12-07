export type MemoryScope = "platform" | "user" | "deal"

export interface MemoryWrite {
  scope: MemoryScope
  subject_id: string
  user_id?: string | null
  kind: string
  key: string
  content?: Record<string, unknown>
  summary?: string | null
  source: string
  confidence?: number | null
  methodology_version?: string | null
  expires_at?: string | null
}

export interface MemoryItem extends MemoryWrite {
  id?: string
  content: Record<string, unknown>
  created_at?: string
  updated_at?: string
}

export interface MemoryQuery {
  scope: MemoryScope
  subjectId: string
  kind?: string
  userId?: string
}
