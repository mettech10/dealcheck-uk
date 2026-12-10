"use client"

/**
 * The Metalyzi assistant: a public Kimi agent behind /api/support-agent/*,
 * never the founder's private agent and never with its memory. Signed-in
 * users only, with a daily message limit. "Talk to a person" switches to
 * the chat with the Metusa team.
 */

import { useEffect, useRef, useState } from "react"
import { RotateCcw } from "lucide-react"
import { getLastAnalysisContext } from "@/lib/support-context"
import type { ClientEvent } from "@/lib/support-agent/protocol"
import { Composer, Markdown, PanelHeader, iconButton, textLink } from "./ui"

export type AssistantStatus = { enabled: boolean; signedIn?: boolean; remaining?: number; limit?: number }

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
const SUGGESTIONS = ["Explain my deal score", "How is stamp duty worked out?", "What does Article 4 mean for an HMO?"]
const PROBLEMS: Record<string, string> = {
  rate_limited: "The assistant is busy right now. Try again in a minute.",
  engine_overloaded: "The assistant is busy right now. Try again in a minute.",
  model_unavailable: "The assistant isn't available right now. Try again in a minute.",
  quota_exceeded: "The assistant isn't available right now. Talk to a person instead.",
  context_length_exceeded: "This chat has got too long. Start a new chat.",
  max_steps: "The assistant ran out of steps before finishing.",
  timeout: "The assistant took too long and stopped.",
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const uid = () => Math.random().toString(36).slice(2, 10)

export default function AssistantChat({
  visible,
  pathname,
  status,
  setStatus,
  onClose,
  onPerson,
}: {
  visible: boolean
  pathname: string
  status: AssistantStatus
  setStatus: (f: (s: AssistantStatus | null) => AssistantStatus | null) => void
  onClose: () => void
  onPerson: (lastQuestion?: string) => void
}) {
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

  /* restore this tab's chat */
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) || "null") as { sid?: string; msgs?: Msg[] } | null
      if (saved?.msgs?.length) {
        sid.current = saved.sid ?? null
        setMsgs(saved.msgs.map((m) => (m.state === "working" ? { ...m, state: "stopped", note: "This answer was cut short when the page reloaded." } : m)))
      }
    } catch {}
  }, [])

  useEffect(() => {
    try {
      if (msgs.length) sessionStorage.setItem(STORE, JSON.stringify({ sid: sid.current, msgs: msgs.slice(-40) }))
      else sessionStorage.removeItem(STORE)
    } catch {}
  }, [msgs])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs, visible])

  useEffect(() => {
    if (!visible) return
    const t = setTimeout(() => boxRef.current?.focus(), 50)
    return () => clearTimeout(t)
  }, [visible])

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
    const joined = () => T.acc + (T.acc && T.live ? "\n\n" : "") + T.live
    const paint = (force = false) => {
      if (force) return patchLast({ text: joined() })
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        patchLast({ text: joined() })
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
      patchLast({ state: "error", step: undefined, text: said || errorText(T.error, status.limit) })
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
        text: T.problem
          ? PROBLEMS[T.problem] || "The assistant hit a problem. Try again."
          : "The assistant finished without writing an answer. Try asking another way.",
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

  const remaining = status.remaining
  const outOfMessages = status.signedIn && remaining === 0
  const lastQuestion = () => [...msgs].reverse().find((m) => m.role === "user")?.text

  return (
    <div className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      <PanelHeader
        title="Metalyzi assistant"
        subtitle="AI answers. Check anything important."
        onClose={onClose}
        actions={
          msgs.length > 0 ? (
            <button type="button" onClick={newChat} className={iconButton} aria-label="Start a new chat" title="New chat">
              <RotateCcw className="size-4" aria-hidden />
            </button>
          ) : null
        }
      />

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

      {status.signedIn ? (
        <Composer
          id="assistant-box"
          label="Message the assistant"
          boxRef={boxRef}
          value={draft}
          onChange={setDraft}
          onSend={() => submit()}
          onStop={stop}
          busy={busy}
          disabled={outOfMessages}
          canSend={!!draft.trim() && !outOfMessages}
          placeholder={outOfMessages ? "No messages left today" : "Ask about your deal…"}
          maxLength={MAX_LEN}
          footer={
            <>
              <button type="button" onClick={() => onPerson(lastQuestion())} className={textLink}>
                Talk to a person
              </button>
              {remaining != null && (
                <span>
                  {remaining} {remaining === 1 ? "message" : "messages"} left today
                </span>
              )}
            </>
          }
        />
      ) : (
        <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <button type="button" onClick={() => onPerson()} className={textLink}>
            Talk to a person
          </button>
        </div>
      )}
    </div>
  )
}

function errorText(code: string, limit?: number): string {
  if (code === "limit_reached")
    return limit
      ? `You've used today's ${limit} messages. The assistant is back tomorrow, or talk to a person below.`
      : "You've used today's messages. The assistant is back tomorrow, or talk to a person below."
  if (code === "busy_today") return "The assistant is very busy today. Talk to a person below, or try again tomorrow."
  if (code === "unauthenticated") return "Your sign-in has expired. Sign in again to keep chatting."
  if (code === "stopped") return "Stopped."
  return "I couldn't reach the assistant just now. Try again, or talk to a person below."
}
