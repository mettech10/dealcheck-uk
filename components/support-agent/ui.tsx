"use client"

/** Pieces shared by the assistant and the chat with the Metusa team. */

import { useEffect, useState, type ReactNode, type RefObject } from "react"
import { ArrowLeft, ArrowUp, Square, X } from "lucide-react"

export const iconButton =
  "inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-quiet hover:text-foreground"

export function PanelHeader({
  title,
  subtitle,
  onBack,
  backLabel,
  actions,
  onClose,
}: {
  title: string
  subtitle: string
  onBack?: () => void
  backLabel?: string
  actions?: ReactNode
  onClose: () => void
}) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-border px-5 pb-3 pt-4">
      <div className="flex min-w-0 items-start gap-2">
        {onBack && (
          <button type="button" onClick={onBack} className={`${iconButton} -ml-2 shrink-0`} aria-label={backLabel ?? "Back"} title={backLabel}>
            <ArrowLeft className="size-4" aria-hidden />
          </button>
        )}
        <div className="min-w-0">
          <h2 className="font-heading text-[15px] font-bold leading-tight">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {actions}
        <button type="button" onClick={onClose} className={iconButton} aria-label="Close the chat">
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </header>
  )
}

/** The message box with its send (or stop) button. */
export function Composer({
  id,
  label,
  boxRef,
  value,
  onChange,
  onSend,
  onStop,
  busy = false,
  disabled = false,
  canSend,
  placeholder,
  maxLength,
  footer,
}: {
  id: string
  label: string
  boxRef?: RefObject<HTMLTextAreaElement | null>
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop?: () => void
  busy?: boolean
  disabled?: boolean
  canSend: boolean
  placeholder: string
  maxLength: number
  footer?: ReactNode
}) {
  return (
    <form
      className="border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy && onStop) onStop()
        else if (canSend) onSend()
      }}
    >
      <div className="flex items-end gap-2 rounded-[18px] bg-surface-2 px-3 py-2 dark:bg-muted">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <textarea
          id={id}
          ref={boxRef}
          rows={1}
          maxLength={maxLength}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!busy && canSend) onSend()
            }
          }}
          placeholder={placeholder}
          className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-faint field-sizing-content"
        />
        <button
          type="submit"
          disabled={busy ? !onStop : !canSend}
          aria-label={busy ? (onStop ? "Stop" : "Sending") : "Send"}
          className={
            busy && onStop
              ? "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background"
              : "inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-cta text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-40 dark:bg-primary dark:text-primary-foreground"
          }
        >
          {busy && onStop ? <Square className="size-3.5 fill-current" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
        </button>
      </div>
      {footer && <div className="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground">{footer}</div>}
    </form>
  )
}

export const textLink = "font-medium underline-offset-4 hover:text-foreground hover:underline"

/** Keep the chat button clear of the cookie banner while it's showing. */
export function useBannerOffset(): number {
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

export function Markdown({ text }: { text: string }) {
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
