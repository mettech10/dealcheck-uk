"use client"

/**
 * The chat button (bottom right) and its panel, in Metalyzi's own style.
 *
 * - With the assistant on (NEXT_PUBLIC_SUPPORT_AGENT=on and the server set
 *   up), the button opens the assistant, and "Talk to a person" switches to
 *   the chat with the Metusa team.
 * - Otherwise the button opens the chat with the team directly.
 * - Anywhere in the app, openSupportChat() (lib/support-context) opens the
 *   chat with the team, optionally with a message ready to send.
 */

import { useCallback, useEffect, useState, type CSSProperties } from "react"
import { usePathname } from "next/navigation"
import { MessageCircle, X } from "lucide-react"
import { OPEN_SUPPORT_EVENT, type OpenSupportDetail } from "@/lib/support-context"
import AssistantChat, { type AssistantStatus } from "./AssistantChat"
import PersonChat, { CHAT_FLAG } from "./PersonChat"
import { useBannerOffset } from "./ui"

const assistantByFlag = process.env.NEXT_PUBLIC_SUPPORT_AGENT === "on"

export default function SupportWidget() {
  const pathname = usePathname() || "/"
  const bannerOffset = useBannerOffset()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"assistant" | "person">("person")
  const [status, setStatus] = useState<AssistantStatus | null>(assistantByFlag ? null : { enabled: false })
  const [prefill, setPrefill] = useState<{ text: string; n: number } | null>(null)
  const [unread, setUnread] = useState(0)

  const assistantOn = Boolean(status?.enabled)

  const loadStatus = useCallback(async () => {
    if (!assistantByFlag) return
    try {
      const r = await fetch("/api/support-agent/status", { cache: "no-store" })
      setStatus((await r.json()) as AssistantStatus)
    } catch {
      setStatus({ enabled: false })
    }
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  /* a reply from the team waiting: shown as a dot on the button */
  useEffect(() => {
    let flagged = false
    try {
      flagged = localStorage.getItem(CHAT_FLAG) === "1"
    } catch {}
    if (!flagged) return
    const peek = async () => {
      if (document.hidden) return
      try {
        const r = await fetch("/api/support/thread?peek=1", { cache: "no-store", credentials: "same-origin" })
        if (r.ok) setUnread(((await r.json()) as { unread?: number }).unread ?? 0)
      } catch {}
    }
    peek()
    const iv = setInterval(peek, 60_000)
    return () => clearInterval(iv)
  }, [])

  /* Report-an-issue buttons and the beta banner open the chat with the team */
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<OpenSupportDetail>).detail
      setMode(d?.mode === "assistant" && assistantOn ? "assistant" : "person")
      if (d?.prefill) setPrefill({ text: d.prefill, n: Date.now() })
      setOpen(true)
    }
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen)
  }, [assistantOn])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  useEffect(() => {
    if (open && mode === "person") setUnread(0)
  }, [open, mode])

  if (!status) return null

  const close = () => setOpen(false)
  const toPerson = (lastQuestion?: string) => {
    if (lastQuestion) setPrefill({ text: lastQuestion, n: Date.now() })
    setMode("person")
  }

  return (
    <>
      {open && (
        <div
          data-support-chat
          role="dialog"
          aria-label={mode === "assistant" ? "Metalyzi assistant" : "Metalyzi support chat"}
          style={{ "--banner": `${bannerOffset}px` } as CSSProperties}
          className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground sm:inset-auto sm:bottom-[calc(6rem+var(--banner))] sm:right-5 sm:h-[min(620px,calc(100dvh-8rem-var(--banner)))] sm:w-[380px] sm:rounded-[20px] sm:border sm:border-foreground"
        >
          {assistantOn && status && (
            <AssistantChat
              visible={mode === "assistant"}
              pathname={pathname}
              status={status}
              setStatus={setStatus}
              onClose={close}
              onPerson={toPerson}
            />
          )}
          <PersonChat
            visible={mode === "person"}
            pathname={pathname}
            prefill={prefill}
            onClose={close}
            onBack={assistantOn ? () => setMode("assistant") : undefined}
          />
        </div>
      )}

      <button
        data-support-chat
        type="button"
        onClick={() => {
          if (!open) {
            setMode(assistantOn ? "assistant" : "person")
            loadStatus()
          }
          setOpen((o) => !o)
        }}
        aria-label={open ? "Close the chat" : unread ? `Open the chat: ${unread} new ${unread === 1 ? "reply" : "replies"}` : "Open the chat"}
        aria-expanded={open}
        style={{ bottom: `${20 + bannerOffset}px` }}
        className={`fixed right-5 z-[60] size-14 items-center justify-center rounded-full bg-cta text-cta-foreground transition-[background-color,transform,bottom] duration-200 hover:bg-cta-hover active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 dark:bg-primary dark:text-primary-foreground ${open ? "hidden sm:inline-flex" : "inline-flex"}`}
      >
        {open ? <X className="size-6" aria-hidden /> : <MessageCircle className="size-6" strokeWidth={2.25} aria-hidden />}
        {!open && unread > 0 && (
          <span className="absolute right-0.5 top-0.5 size-3.5 rounded-full border-2 border-background bg-foreground" aria-hidden />
        )}
      </button>
    </>
  )
}
