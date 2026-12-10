"use client"

/**
 * The Metalyzi assistant on the chat icon (bottom right).
 *
 * Talks to a public Kimi agent through /api/support-agent/* — never the
 * founder's private agent, and never with its memory. Signed-in users only,
 * with a daily message limit. "Talk to a person" hands over to Crisp.
 *
 * Shown only when NEXT_PUBLIC_SUPPORT_AGENT=on. If the server says the
 * assistant isn't set up, the icon goes back to Crisp.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { ArrowUp, RotateCcw, Square, X } from "lucide-react"
import {
  getLastAnalysisContext,
  handOverToCrisp,
  onCrispOpenChange,
  openSupportChat,
} from "@/lib/crisp-context"
import type { ClientEvent } from "@/lib/support-agent/protocol"

type Status = { enabled: boolean; signedIn?: boolean; remaining?: number; limit?: number }
type Msg = {
  id: string
  role: "user" | "agent"
  text: string
  state?: "working" | "done" | "error" | "stopped"
  step?: string
  note?: string
}

const STORE = "metalyzi-assistant"
const MAX_LEN = 2000
const SUGGESTIONS = [
  "Explain my deal score",
  "How is stamp duty worked out?",
  "What does Article 4 mean for an HMO?",
]
const PROBLEMS: Record<string, string> = {
  rate_limited: "The assistant is busy right now. Try again in a minute.",
  engine_overloaded: "The assistant is busy right now. Try again in a minute.",
  model_unavailable: "The assistant isn't available right now. Try again in a minute.",
  quota_exceeded: "The assistant isn't available right now. Talk to a person instead.",
  context_length_exceeded: "This chat has got too long. Start a new chat.",
  max_steps: "The assistant ran out of steps before finishing.",
  timeout: "The assistant took too long and stopped.",
}

const enabledByFlag = process.env.NEXT_PUBLIC_SUPPORT_AGENT === "on"
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const uid = () => Math.random().toString(36).slice(2, 10)

const crispAvailable = Boolean(process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID)

/**
 * The site's chat button, in the site's own colours. It opens the
 * assistant when that's switched on, otherwise Crisp.
 */
export default function SupportAgent() {
  if (!enabledByFlag && !crispAvailable) return null
  return <Assistant />
}

/** Keep the button clear of the cookie banner while it's showing. */
function useBannerOffset(): number {
  const [h, setH] = useState(0)
  useEffect(() => {
    let ro: ResizeObserver | null = null
    let seen: Element | null = null
    const check = () => {
      const el = document.querySelector("[data-cookie-consent]")
      if (el === seen) return
      ro?.disconnect()
      seen = el
      if (!el) return setH(0)
      ro = new ResizeObserver(() => setH(Math.ceil(el.getBoundingClientRect().height)))
      ro.observe(el)
    }
    check()
    const mo = new MutationObserver(check)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => {
      mo.disconnect()
      ro?.disconnect()
    }
  }, [])
  return h
}

function Assistant() {
  const pathname = usePathname() || "/"
  const [status, setStatus] = useState<Status | null>(null)
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)

  const sid = useRef<string | null>(null)
  const cursor = useRef("")
  const turnCtl = useRef<AbortController | null>(null)
  const conn = useRef<AbortController | null>(null)
  const lastByte = useRef(0)
  const resumeFlag = useRef(false)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  /* ── status, and restoring this tab's chat ─────────────────── */
  const [crispOpen, setCrispOpen] = useState(false)
  const bannerOffset = useBannerOffset()
  useEffect(() => onCrispOpenChange(setCrispOpen), [])

  const loadStatus = useCallback(async () => {
    if (!enabledByFlag) return setStatus({ enabled: false })
    try {
      const r = await fetch("/api/support-agent/status", { cache: "no-store" })
      setStatus((await r.json()) as Status)
    } catch {
      setStatus({ enabled: false })
    }
  }, [])

  useEffect(() => {
    loadStatus()
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) || "null") as { sid?: string; msgs?: Msg[] } | null
      if (saved?.msgs?.length) {
        sid.current = saved.sid ?? null
        setMsgs(saved.msgs.map((m) => (m.state === "working" ? { ...m, state: "stopped", note: "This answer was cut short when the page reloaded." } : m)))
      }
    } catch {}
  }, [loadStatus])

  useEffect(() => {
    try {
      if (msgs.length) sessionStorage.setItem(STORE, JSON.stringify({ sid: sid.current, msgs: msgs.slice(-40) }))
      else sessionStorage.removeItem(STORE)
    } catch {}
  }, [msgs])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs, open])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => boxRef.current?.focus(), 50)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => {
      clearTimeout(t)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  /* a quiet connection is replaced without ending the turn: Kimi sends a
     heartbeat every 30 seconds, and a laptop lid or a phone in a pocket
     often leaves a dead connection behind */
  useEffect(() => {
    const kick = () => {
      if (conn.current && turnCtl.current) {
        resumeFlag.current = true
        conn.current.abort()
      }
    }
    const iv = setInterval(() => {
      if (conn.current && Date.now() - lastByte.current > 50_000) kick()
    }, 5000)
    const vis = () => {
      if (!document.hidden && Date.now() - lastByte.current > 4000) kick()
    }
    document.addEventListener("visibilitychange", vis)
    return () => {
      clearInterval(iv)
      document.removeEventListener("visibilitychange", vis)
    }
  }, [])

  const patchLast = (p: Partial<Msg>) =>
    setMsgs((all) => {
      const i = all.length - 1
      if (i < 0 || all[i].role !== "agent") return all
      const next = all.slice()
      next[i] = { ...all[i], ...p }
      return next
    })

  /* ── one turn ──────────────────────────────────────────────── */
  async function readSSE(r: Response, on: (ev: ClientEvent) => "stop" | void) {
    const rd = r.body!.getReader()
    const dec = new TextDecoder()
    let buf = ""
    try {
      for (;;) {
        const { value, done } = await rd.read()
        if (done) return
        lastByte.current = Date.now()
        buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, "\n")
        let k: number
        while ((k = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, k)
          buf = buf.slice(k + 2)
          let id = ""
          let data = ""
          for (const ln of frame.split("\n")) {
            if (ln.startsWith("id:")) id = ln.slice(3).trim()
            else if (ln.startsWith("data:")) data += (data ? "\n" : "") + ln.slice(5).replace(/^ /, "")
          }
          if (id) cursor.current = id
          if (!data) continue
          let ev: ClientEvent
          try {
            ev = JSON.parse(data)
          } catch {
            continue
          }
          if (on(ev) === "stop") return
        }
      }
    } finally {
      try {
        rd.cancel()
      } catch {}
    }
  }

  const connect = (turn: AbortSignal, url: string, init: RequestInit = {}) => {
    const c = new AbortController()
    conn.current = c
    lastByte.current = Date.now()
    turn.addEventListener("abort", () => c.abort(), { once: true })
    return fetch(url, { ...init, signal: c.signal, credentials: "same-origin" })
  }

  async function runTurn(text: string) {
    const ctl = new AbortController()
    turnCtl.current = ctl
    const T = { active: false, done: false, resume: false, error: "", problem: "", stop: "", acc: "", live: "", frames: 0 }
    let frame = 0
    const paint = (force = false) => {
      const text = T.acc + (T.acc && T.live ? "\n\n" : "") + T.live
      if (force) return patchLast({ text })
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        patchLast({ text: T.acc + (T.acc && T.live ? "\n\n" : "") + T.live })
      })
    }
    const on = (ev: ClientEvent): "stop" | void => {
      if (ev.t !== "session" && ev.t !== "limit") T.frames++
      switch (ev.t) {
        case "session":
          sid.current = ev.id
          return
        case "limit":
          setStatus((s) => (s ? { ...s, remaining: ev.remaining } : s))
          return
        case "fail":
          T.error = ev.code
          return "stop"
        case "resume":
          T.resume = true
          return "stop"
        case "status":
          if (ev.s === "running") T.active = true
          else if ((ev.s === "idle" && T.active) || ev.s === "terminated") {
            T.done = true
            T.stop = ev.s === "terminated" ? "terminated" : ev.stop || ""
            return "stop"
          }
          return
        case "problem":
          T.problem = ev.code
          return
        case "step":
          T.active = true
          patchLast({ step: ev.label })
          return
        case "text":
          T.active = true
          T.live += ev.d
          patchLast({ step: "Writing" })
          paint()
          return
        case "message":
          T.active = true
          if (ev.text) T.acc += (T.acc ? "\n\n" : "") + ev.text
          T.live = ""
          paint()
          return
      }
    }

    cursor.current = ""
    try {
      const r = await connect(ctl.signal, "/api/support-agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session: sid.current || undefined,
          text,
          context: { ...(getLastAnalysisContext() ?? {}), path: pathname },
        }),
      })
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        T.error = d.error || `http_${r.status}`
        if (r.status === 401) setStatus((s) => (s ? { ...s, signedIn: false } : s))
        if (r.status === 429 && d.error === "limit_reached") setStatus((s) => (s ? { ...s, remaining: 0 } : s))
      } else {
        await readSSE(r, on)
      }
    } catch {
      if (ctl.signal.aborted) T.error = "stopped"
      else if (cursor.current) T.resume = true
      else T.error = "unreachable"
    }

    /* dropped, or handed over before Vercel's time limit: carry on from the
       last cursor while the agent keeps working; six empty tries ends it */
    let fails = 0
    while (!T.done && !T.error && !ctl.signal.aborted && sid.current && cursor.current && fails < 6) {
      if (!(T.resume || resumeFlag.current) || fails) await sleep(Math.min(8000, 600 * 2 ** fails))
      T.resume = false
      resumeFlag.current = false
      const seen = T.frames
      try {
        const r = await connect(
          ctl.signal,
          `/api/support-agent/stream?session=${encodeURIComponent(sid.current)}&cursor=${encodeURIComponent(cursor.current)}`,
        )
        if (r.ok) await readSSE(r, on)
        else if (r.status === 401 || r.status === 404) break
      } catch {
        if (ctl.signal.aborted) break
      }
      fails = T.frames > seen ? 0 : fails + 1
    }

    if (frame) cancelAnimationFrame(frame)
    paint(true)
    const said = (T.acc + T.live).trim()
    if (ctl.signal.aborted) {
      patchLast({ state: "stopped", step: undefined, note: said ? "Stopped." : undefined, text: said || "Stopped." })
    } else if (T.error) {
      if (/^(send_failed_4|stream_closed)/.test(T.error)) sid.current = null
      patchLast({ state: "error", step: undefined, text: said || errorText(T.error, status?.limit) })
    } else if (said) {
      patchLast({
        state: "done",
        step: undefined,
        note: !T.done
          ? "The connection dropped before the assistant finished, so this answer may be cut short."
          : T.problem
            ? PROBLEMS[T.problem]
            : undefined,
      })
    } else {
      patchLast({
        state: "error",
        step: undefined,
        text: T.problem ? PROBLEMS[T.problem] || "The assistant hit a problem. Try again." : "The assistant finished without writing an answer. Try asking another way.",
      })
    }
    turnCtl.current = null
    conn.current = null
  }

  async function submit(raw?: string) {
    const text = (raw ?? draft).trim().slice(0, MAX_LEN)
    if (!text || busy) return
    setDraft("")
    setBusy(true)
    setMsgs((m) => [...m, { id: uid(), role: "user", text }, { id: uid(), role: "agent", text: "", state: "working", step: "Reading your question" }])
    try {
      await runTurn(text)
    } finally {
      setBusy(false)
    }
  }

  function stop() {
    if (!turnCtl.current) return
    turnCtl.current.abort()
    if (sid.current) {
      fetch("/api/support-agent/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: sid.current }),
      }).catch(() => {})
    }
  }

  function newChat() {
    if (busy) stop()
    sid.current = null
    cursor.current = ""
    setMsgs([])
    boxRef.current?.focus()
  }

  function talkToPerson() {
    const lastQ = [...msgs].reverse().find((m) => m.role === "user")?.text
    setOpen(false)
    handOverToCrisp(lastQ)
  }

  if (!status) return null
  if (!status.enabled && !crispAvailable) return null

  const remaining = status.remaining
  const outOfMessages = status.signedIn && remaining === 0

  return (
    <>
      {open && status.enabled && (
        <div
          role="dialog"
          aria-label="Metalyzi assistant"
          style={{ "--banner": `${bannerOffset}px` } as CSSProperties}
          className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground sm:inset-auto sm:bottom-[calc(6rem+var(--banner))] sm:right-5 sm:h-[min(620px,calc(100dvh-8rem-var(--banner)))] sm:w-[380px] sm:rounded-[20px] sm:border sm:border-foreground"
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 pb-3 pt-4">
            <div>
              <h2 className="font-heading text-[15px] font-bold leading-tight">Metalyzi assistant</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">AI answers. Check anything important.</p>
            </div>
            <div className="flex items-center gap-1">
              {msgs.length > 0 && (
                <button
                  type="button"
                  onClick={newChat}
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-quiet hover:text-foreground"
                  aria-label="Start a new chat"
                  title="New chat"
                >
                  <RotateCcw className="size-4" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-quiet hover:text-foreground"
                aria-label="Close the assistant"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          </header>

          <div ref={listRef} className="flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
            {!status.signedIn ? (
              <div className="space-y-4 text-sm">
                <p className="font-heading text-lg font-bold leading-snug">Questions about a deal or how Metalyzi works?</p>
                <p className="text-muted-foreground">Sign in to chat with the assistant. It can explain your results, the figures behind them and how to use each tool.</p>
                <a
                  href={`/login?returnTo=${encodeURIComponent(pathname)}`}
                  className="inline-flex min-h-11 items-center rounded-full bg-cta px-5 text-sm font-bold text-cta-foreground transition-colors hover:bg-cta-hover dark:bg-primary dark:text-primary-foreground"
                >
                  Sign in
                </a>
              </div>
            ) : msgs.length === 0 ? (
              <div className="space-y-4 text-sm">
                <p className="font-heading text-lg font-bold leading-snug">How can I help?</p>
                <p className="text-muted-foreground">Ask about your analysis, the figures behind it, or how to use Metalyzi. It isn&apos;t financial advice.</p>
                <div className="flex flex-col items-start gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy || outOfMessages}
                      onClick={() => submit(s)}
                      className="rounded-full bg-quiet px-4 py-2 text-left text-sm font-medium transition-colors hover:bg-quiet-hover disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ol className="space-y-5">
                {msgs.map((m) => (
                  <li key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
                    {m.role === "user" ? (
                      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-quiet px-4 py-2.5 text-sm">{m.text}</p>
                    ) : (
                      <div className="text-sm leading-relaxed">
                        {m.state === "working" && (
                          <p className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="size-1.5 animate-pulse rounded-full bg-foreground motion-reduce:animate-none" aria-hidden />
                            {m.step || "Thinking"}
                          </p>
                        )}
                        {m.text && (
                          <div className={m.state === "error" ? "text-destructive" : ""}>
                            <Markdown text={m.text} />
                          </div>
                        )}
                        {m.note && <p className="mt-2 text-xs text-muted-foreground">{m.note}</p>}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>

          {status.signedIn && (
            <form
              className="border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (busy) stop()
                else submit()
              }}
            >
              <div className="flex items-end gap-2 rounded-[18px] bg-surface-2 px-3 py-2 dark:bg-muted">
                <label htmlFor="assistant-box" className="sr-only">
                  Message the assistant
                </label>
                <textarea
                  id="assistant-box"
                  ref={boxRef}
                  rows={1}
                  maxLength={MAX_LEN}
                  value={draft}
                  disabled={outOfMessages}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      if (!busy) submit()
                    }
                  }}
                  placeholder={outOfMessages ? "No messages left today" : "Ask about your deal…"}
                  className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-faint field-sizing-content"
                />
                <button
                  type="submit"
                  disabled={!busy && (!draft.trim() || outOfMessages)}
                  aria-label={busy ? "Stop the assistant" : "Send"}
                  className={
                    busy
                      ? "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background"
                      : "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-cta text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-40 dark:bg-primary dark:text-primary-foreground"
                  }
                >
                  {busy ? <Square className="size-3.5 fill-current" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground">
                <button type="button" onClick={talkToPerson} className="font-medium underline-offset-4 hover:text-foreground hover:underline">
                  Talk to a person
                </button>
                {remaining != null && (
                  <span>
                    {remaining} {remaining === 1 ? "message" : "messages"} left today
                  </span>
                )}
              </div>
            </form>
          )}
          {!status.signedIn && (
            <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
              <button type="button" onClick={talkToPerson} className="font-medium underline-offset-4 hover:text-foreground hover:underline">
                Talk to a person
              </button>
            </div>
          )}
        </div>
      )}

      {!crispOpen && (
        <button
          type="button"
          onClick={() => {
            if (!status.enabled) return openSupportChat()
            setOpen((o) => !o)
            if (!open) loadStatus()
          }}
          aria-label={!status.enabled ? "Chat with us" : open ? "Close the Metalyzi assistant" : "Open the Metalyzi assistant"}
          aria-expanded={status.enabled ? open : undefined}
          style={{ bottom: `${20 + bannerOffset}px` }}
          className={`fixed right-5 z-[60] size-14 items-center justify-center rounded-full bg-[#0B3D3A] text-cta transition-[background-color,transform,bottom] duration-200 hover:bg-[#0F4D49] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 dark:ring-1 dark:ring-cta/30 ${open ? "hidden sm:inline-flex" : "inline-flex"}`}
        >
          {open ? <X className="size-6" strokeWidth={2.25} aria-hidden /> : <ChatMark />}
        </button>
      )}
    </>
  )
}

/** The chat button's mark: a solid teal speech bubble with three dots. */
function ChatMark() {
  return (
    <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
      <path
        d="M6 4.5h16a3.5 3.5 0 0 1 3.5 3.5v9a3.5 3.5 0 0 1-3.5 3.5h-8.2l-5.3 4.1c-.6.5-1.5 0-1.5-.8v-3.3H6A3.5 3.5 0 0 1 2.5 17V8A3.5 3.5 0 0 1 6 4.5Z"
        fill="currentColor"
      />
      <circle cx="9" cy="12.5" r="1.6" fill="#0B3D3A" />
      <circle cx="14" cy="12.5" r="1.6" fill="#0B3D3A" />
      <circle cx="19" cy="12.5" r="1.6" fill="#0B3D3A" />
    </svg>
  )
}

function errorText(code: string, limit?: number): string {
  if (code === "limit_reached") return `You've used today's ${limit ?? ""} messages. The assistant is back tomorrow, or talk to a person below.`.replace("  ", " ")
  if (code === "busy_today") return "The assistant is very busy today. Talk to a person below, or try again tomorrow."
  if (code === "unauthenticated") return "Your sign-in has expired. Sign in again to keep chatting."
  if (code === "stopped") return "Stopped."
  return "I couldn't reach the assistant just now. Try again, or talk to a person below."
}

/* ── A small, safe Markdown renderer: paragraphs, lists, bold, code, links ── */

function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const t = m[0]
    const k = `${key}-${i++}`
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-quiet px-1 py-0.5 text-[0.85em]">{t.slice(1, -1)}</code>)
    else {
      const mm = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(t)
      out.push(
        mm ? (
          <a key={k} href={mm[2]} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
            {mm[1]}
          </a>
        ) : (
          t
        ),
      )
    }
    last = m.index + t.length
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}

function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/)
  return (
    <div className="space-y-2.5 break-words">
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter((l) => l.trim())
        if (!lines.length) return null
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          const ordered = /^\s*\d/.test(lines[0])
          const items = lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `${bi}-${li}`)}</li>)
          return ordered ? (
            <ol key={bi} className="list-decimal space-y-1 pl-5">{items}</ol>
          ) : (
            <ul key={bi} className="list-disc space-y-1 pl-5">{items}</ul>
          )
        }
        if (lines.length === 1 && /^#{1,6}\s/.test(lines[0])) {
          return (
            <p key={bi} className="font-heading font-bold">
              {inline(lines[0].replace(/^#{1,6}\s+/, ""), `${bi}`)}
            </p>
          )
        }
        return (
          <p key={bi} className="whitespace-pre-wrap">
            {inline(lines.map((l) => l.replace(/^#{1,6}\s+/, "")).join("\n"), `${bi}`)}
          </p>
        )
      })}
    </div>
  )
}
