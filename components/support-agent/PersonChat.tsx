"use client"

/**
 * "Talk to a person": a live chat with the Metusa team, in Metalyzi's own
 * style (it replaced Crisp). Messages are saved through /api/support/*, and
 * the team replies from Metusa Studio. Replies show here, and by email when
 * the user isn't on the site to see them.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { Composer, PanelHeader } from "./ui"
import { MAX_BODY, type ChatMessage, type ChatThread } from "@/lib/support-chat/rules"

export const CHAT_FLAG = "metalyzi-support-chat"

const ERRORS: Record<string, string> = {
  email_needed: "Add your email address so we can reply.",
  bad_message: "Write a message first (up to 4,000 characters).",
  slow_down: "That's a lot of messages in a short time. Wait a few minutes, then try again.",
  busy: "The chat is very busy right now. Email support@metalyzi.co.uk instead.",
}

const time = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return new Intl.DateTimeFormat("en-GB", today ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d)
}

export default function PersonChat({
  visible,
  pathname,
  prefill,
  onClose,
  onBack,
}: {
  visible: boolean
  pathname: string
  prefill: { text: string; n: number } | null
  onClose: () => void
  onBack?: () => void
}) {
  const [loaded, setLoaded] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [thread, setThread] = useState<ChatThread | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState("")
  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [company, setCompany] = useState("") // hidden from people; bots fill it in
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/support/thread", { cache: "no-store", credentials: "same-origin" })
      if (!r.ok) throw new Error()
      const d = (await r.json()) as { signedIn: boolean; thread: ChatThread | null; messages: ChatMessage[] }
      setSignedIn(d.signedIn)
      setThread(d.thread)
      setMessages(d.messages)
      setLoaded(true)
    } catch {
      setLoaded(true)
    }
  }, [])

  /* check for replies while the chat is open */
  useEffect(() => {
    if (!visible) return
    load()
    const iv = setInterval(() => {
      if (!document.hidden) load()
    }, 5000)
    return () => clearInterval(iv)
  }, [visible, load])

  useEffect(() => {
    if (prefill?.text) setDraft(prefill.text)
  }, [prefill])

  useEffect(() => {
    if (!visible) return
    const t = setTimeout(() => boxRef.current?.focus(), 50)
    return () => clearTimeout(t)
  }, [visible, prefill])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, visible])

  const open = thread?.status === "open"
  const needsDetails = loaded && !signedIn && !open

  async function send() {
    const body = draft.trim()
    if (!body || sending) return
    if (needsDetails && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(ERRORS.email_needed)
      return
    }
    setSending(true)
    setError("")
    const temp: ChatMessage = { id: `temp-${Date.now()}`, sender: "user", body, created_at: new Date().toISOString() }
    setMessages((m) => (open ? [...m, temp] : [temp]))
    setDraft("")
    try {
      const r = await fetch("/api/support/messages", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, email: email.trim() || undefined, name: name.trim() || undefined, page: pathname, company }),
      })
      const d = (await r.json().catch(() => ({}))) as { error?: string; thread?: ChatThread | null; messages?: ChatMessage[] }
      if (!r.ok) throw new Error(d.error || "unavailable")
      if (d.thread) setThread(d.thread)
      if (d.messages) setMessages(d.messages)
      try {
        localStorage.setItem(CHAT_FLAG, "1")
      } catch {}
    } catch (e) {
      const code = e instanceof Error ? e.message : ""
      setMessages((m) => m.filter((x) => x.id !== temp.id))
      setDraft(body)
      setError(ERRORS[code] || "Your message didn't go through. Try again, or email support@metalyzi.co.uk.")
    } finally {
      setSending(false)
    }
  }

  const shown = open ? messages : messages.filter((m) => m.id.startsWith("temp-"))

  return (
    <div className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      <PanelHeader
        title="Metalyzi support"
        subtitle="Chat with the team. We reply here and by email."
        onClose={onClose}
        onBack={onBack}
        backLabel="Back to the assistant"
      />

      <div ref={listRef} className="flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
        {!loaded ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : shown.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p className="font-heading text-lg font-bold leading-snug">Talk to the Metalyzi team</p>
            <p className="text-muted-foreground">
              Ask about your account, a result that looks wrong, or anything else. We&apos;ll reply here, and by email if you&apos;ve left the page.
            </p>
            {thread?.status === "closed" && <p className="text-xs text-muted-foreground">Your last conversation was closed. Send a message to start a new one.</p>}
          </div>
        ) : (
          <ol className="space-y-4">
            {shown.map((m) => (
              <li key={m.id} className={m.sender === "user" ? "flex flex-col items-end" : "flex flex-col items-start"}>
                {m.sender === "owner" && <span className="mb-1 text-xs font-semibold">Metalyzi team</span>}
                <p
                  className={
                    m.sender === "user"
                      ? "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-quiet px-4 py-2.5 text-sm"
                      : "max-w-[90%] whitespace-pre-wrap break-words text-sm leading-relaxed"
                  }
                >
                  {m.body}
                </p>
                <span className="mt-1 text-[11px] text-faint">{m.id.startsWith("temp-") ? "Sending…" : time(m.created_at)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {needsDetails && (
        <div className="space-y-2 border-t border-border px-5 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="sr-only" htmlFor="support-name">
              Your name
            </label>
            <input
              id="support-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoComplete="name"
              placeholder="Your name"
              className="min-h-10 rounded-xl bg-surface-2 px-3 text-sm outline-none placeholder:text-faint focus-visible:ring-1 focus-visible:ring-foreground dark:bg-muted"
            />
            <label className="sr-only" htmlFor="support-email">
              Your email (required)
            </label>
            <input
              id="support-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              autoComplete="email"
              placeholder="Your email"
              className="min-h-10 rounded-xl bg-surface-2 px-3 text-sm outline-none placeholder:text-faint focus-visible:ring-1 focus-visible:ring-foreground dark:bg-muted"
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            We only use your email to reply to you.{" "}
            <a href="/privacy-policy" className="underline underline-offset-2">
              Privacy policy
            </a>
          </p>
        </div>
      )}
      {/* Hidden from people: a bot that fills it in is ignored. */}
      <input
        tabIndex={-1}
        aria-hidden
        autoComplete="off"
        value={company}
        onChange={(e) => setCompany(e.target.value)}
        className="absolute -left-[9999px] size-px opacity-0"
        name="company"
      />

      {error && (
        <p role="alert" className="px-5 pt-2 text-xs text-destructive">
          {error}
        </p>
      )}

      <Composer
        id="support-box"
        label="Message the Metalyzi team"
        boxRef={boxRef}
        value={draft}
        onChange={(v) => {
          setDraft(v)
          if (error) setError("")
        }}
        onSend={send}
        busy={sending}
        canSend={!!draft.trim() && !sending}
        placeholder="Write a message…"
        maxLength={MAX_BODY}
      />
    </div>
  )
}
