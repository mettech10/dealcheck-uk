"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { AlertTriangle, Loader2, Plus, Send, Sparkles } from "lucide-react"
import { AdvisorFlagList } from "@/components/advisor/advisor-flags"
import { AdvisorMarkdown } from "@/components/advisor/advisor-markdown"
import { Button } from "@/components/ui/button"
import {
  AdvisorClientError,
  advisorChat,
  getAdvisorConversation,
  listAdvisorConversations,
} from "@/lib/advisor/client"
import {
  ADVISOR_DISCLAIMER,
  ADVISOR_SUGGESTED_PROMPTS,
  ADVISOR_UNAVAILABLE_MESSAGE,
  ADVISOR_UPGRADE_HREF,
  advisorUsageLabel,
  disclaimerText,
} from "@/lib/advisor/copy"
import type { AdvisorConversationSummary, AdvisorFlag } from "@/lib/advisor/types"
import { cn } from "@/lib/utils"

export type AdvisorPanelError =
  | { kind: "unavailable"; message: string }
  | { kind: "rate_limit"; message: string; upgradeHref: string; used: number | null; limit: number | null }
  | { kind: "unauthorized"; message: string }
  | { kind: "error"; message: string }

export interface AdvisorTranscriptMessage {
  role: "user" | "assistant"
  content: string
  created_at?: string
  flags?: AdvisorFlag[]
  disclaimer?: string
}

export function toAdvisorPanelError(err: unknown): AdvisorPanelError {
  if (err instanceof AdvisorClientError) {
    if (err.kind === "rate_limit") {
      return {
        kind: "rate_limit",
        message: err.message,
        upgradeHref: err.upgradeHref || ADVISOR_UPGRADE_HREF,
        used: err.used,
        limit: err.limit,
      }
    }
    if (err.kind === "unauthorized") return { kind: "unauthorized", message: err.message }
    if (err.kind === "error") return { kind: "error", message: err.message }
    return { kind: "unavailable", message: ADVISOR_UNAVAILABLE_MESSAGE }
  }
  return { kind: "unavailable", message: ADVISOR_UNAVAILABLE_MESSAGE }
}

export function AdvisorDisclaimerNote({ text }: { text?: string | null }) {
  return (
    <p data-advisor-disclaimer role="note" className="text-[11px] leading-relaxed text-muted-foreground">
      {disclaimerText(text)}
    </p>
  )
}

export function AdvisorPanelView({
  dealId,
  conversations,
  activeConversationId,
  messages,
  sending,
  loadingThread,
  error,
  draft,
  onDraft,
  onSend,
  onNewChat,
  onSelectConversation,
  onRetry,
}: {
  dealId: string | null
  conversations: AdvisorConversationSummary[]
  activeConversationId: string | null
  messages: AdvisorTranscriptMessage[]
  sending: boolean
  loadingThread: boolean
  error: AdvisorPanelError | null
  draft: string
  onDraft: (value: string) => void
  onSend: (text: string) => void
  onNewChat: () => void
  onSelectConversation: (id: string) => void
  onRetry: () => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const blocked = error?.kind === "unavailable" || error?.kind === "rate_limit" || error?.kind === "unauthorized"
  const unavailableScreen = error?.kind === "unavailable" && messages.length === 0

  useEffect(() => {
    const node = scroller.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [messages, sending, error])

  return (
    <div data-advisor-panel className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex items-start justify-between gap-3 border-b border-border/60 px-4 pb-3 pr-12 pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Deal Advisor</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {dealId ? "Asking about this deal" : "General question"}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onNewChat} className="shrink-0">
          <Plus className="size-3.5" />
          New chat
        </Button>
      </header>

      <div className="flex gap-2 overflow-x-auto border-b border-border/40 px-4 py-2">
        {conversations.length === 0 ? (
          <p className="py-1 text-xs text-muted-foreground">No conversations yet</p>
        ) : (
          conversations.map((conversation) => {
            const selected = conversation.id === activeConversationId
            return (
              <button
                key={conversation.id}
                type="button"
                onClick={() => onSelectConversation(conversation.id)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "max-w-[180px] shrink-0 truncate rounded-full border px-3 py-1 text-xs",
                  selected
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/70 text-muted-foreground hover:text-foreground",
                )}
              >
                {conversation.title || "Conversation"}
              </button>
            )
          })
        )}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {unavailableScreen && error?.kind === "unavailable" ? (
          <div
            data-advisor-state="unavailable"
            role="status"
            className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-foreground">Advisor unavailable</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  The Advisor didn&apos;t respond. Nothing was answered in the app — try again in a moment.
                </p>
              </div>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : messages.length === 0 && !loadingThread ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Ask about the numbers, the risks, or the licence. Suggested questions:
            </p>
            <div className="flex flex-col gap-2">
              {ADVISOR_SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  data-advisor-prompt={prompt}
                  onClick={() => onSend(prompt)}
                  disabled={sending || blocked}
                  className="rounded-lg border border-border/70 bg-card px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3" aria-live="polite">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${message.created_at ?? index}-${index}`}
                className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[95%] rounded-xl px-3 py-2",
                    message.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/60 bg-card text-foreground",
                  )}
                >
                  {message.role === "assistant" ? (
                    <AdvisorMarkdown source={message.content} />
                  ) : (
                    <p className="whitespace-pre-wrap text-sm">{message.content}</p>
                  )}
                  {message.role === "assistant" && message.flags && message.flags.length > 0 ? (
                    <div className="mt-2">
                      <AdvisorFlagList flags={message.flags} />
                    </div>
                  ) : null}
                  {message.role === "assistant" ? (
                    <div className="mt-2 border-t border-border/50 pt-2">
                      <AdvisorDisclaimerNote text={message.disclaimer ?? ADVISOR_DISCLAIMER} />
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
            {sending || loadingThread ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                {loadingThread ? "Loading conversation…" : "Thinking…"}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {error && !unavailableScreen ? (
        <div
          data-advisor-state={error.kind === "rate_limit" ? "rate-limit" : error.kind}
          className="mx-4 mb-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground"
        >
          <p>{error.kind === "unavailable" ? "Advisor unavailable" : error.message}</p>
          {error.kind === "rate_limit" ? (
            <>
              {advisorUsageLabel(error.used, error.limit) ? (
                <p data-advisor-quota className="mt-1 text-sm font-medium text-foreground">
                  {advisorUsageLabel(error.used, error.limit)}
                </p>
              ) : null}
              <Link href={error.upgradeHref} className="mt-1 inline-flex text-sm font-medium text-primary underline">
                Upgrade to Pro
              </Link>
            </>
          ) : null}
          {error.kind === "unauthorized" ? (
            <Link href="/login" className="mt-1 inline-flex text-sm font-medium text-primary underline">
              Sign in
            </Link>
          ) : null}
          {error.kind === "unavailable" ? (
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onRetry}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      <form
        className="border-t border-border/60 p-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!blocked) onSend(draft)
        }}
      >
        <label htmlFor="advisor-draft" className="sr-only">
          Message the Deal Advisor
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="advisor-draft"
            value={draft}
            rows={2}
            disabled={blocked || sending}
            placeholder="Ask about this deal"
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                if (!blocked) onSend(draft)
              }
            }}
            className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 max-h-32 min-h-16 w-full resize-none rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px] disabled:opacity-50"
          />
          <Button type="submit" size="icon" disabled={blocked || sending || !draft.trim()} aria-label="Send">
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </form>

      <div className="px-4 pb-4">
        <AdvisorDisclaimerNote />
      </div>
    </div>
  )
}

export function AdvisorPanel({
  dealId,
  dealSource,
  active,
}: {
  dealId: string | null
  dealSource?: "saved_analyses" | "deals" | "marketplace_deals" | null
  active: boolean
}) {
  const [conversations, setConversations] = useState<AdvisorConversationSummary[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<AdvisorTranscriptMessage[]>([])
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [loadingThread, setLoadingThread] = useState(false)
  const [error, setError] = useState<AdvisorPanelError | null>(null)
  const [listAttempt, setListAttempt] = useState(0)
  const messagesRef = useRef(messages)
  messagesRef.current = messages

  useEffect(() => {
    setConversationId(null)
    setActiveConversationId(null)
    setMessages([])
    setError(null)
    setDraft("")
  }, [dealId, dealSource])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    listAdvisorConversations()
      .then((rows) => {
        if (!cancelled) setConversations(rows)
      })
      .catch((err) => {
        if (cancelled || messagesRef.current.length > 0) return
        setError(toAdvisorPanelError(err))
      })
    return () => {
      cancelled = true
    }
  }, [active, listAttempt])

  async function send(text: string) {
    const message = text.trim()
    if (!message || sending) return
    setDraft("")
    setError(null)
    setMessages((prev) => [
      ...prev,
      { role: "user", content: message, created_at: new Date().toISOString() },
    ])
    setSending(true)
    try {
      let streamed = false
      const res = await advisorChat(
        {
          message,
          deal_id: dealId,
          deal_source: dealSource,
          conversation_id: conversationId,
        },
        {
          onDelta: (chunk) => {
            streamed = true
            setMessages((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last?.role === "assistant" && last.created_at === "streaming") {
                next[next.length - 1] = { ...last, content: last.content + chunk }
                return next
              }
              next.push({
                role: "assistant",
                content: chunk,
                created_at: "streaming",
              })
              return next
            })
          },
        },
      )
      setConversationId(res.conversation_id)
      setActiveConversationId(res.conversation_id)
      setMessages((prev) => {
        const finished = {
          role: "assistant" as const,
          content: res.reply,
          created_at: new Date().toISOString(),
          flags: res.flags,
          disclaimer: res.disclaimer,
        }
        if (!streamed) return [...prev, finished]
        const next = [...prev]
        const last = next[next.length - 1]
        if (last?.role === "assistant") next[next.length - 1] = finished
        else next.push(finished)
        return next
      })
      setListAttempt((n) => n + 1)
    } catch (err) {
      setError(toAdvisorPanelError(err))
    } finally {
      setSending(false)
    }
  }

  async function selectConversation(id: string) {
    if (loadingThread) return
    setLoadingThread(true)
    setError(null)
    try {
      const conversation = await getAdvisorConversation(id)
      setConversationId(conversation.id)
      setActiveConversationId(conversation.id)
      setMessages(conversation.messages)
    } catch (err) {
      setError(toAdvisorPanelError(err))
    } finally {
      setLoadingThread(false)
    }
  }

  return (
    <AdvisorPanelView
      dealId={dealId}
      conversations={conversations}
      activeConversationId={activeConversationId}
      messages={messages}
      sending={sending}
      loadingThread={loadingThread}
      error={error}
      draft={draft}
      onDraft={setDraft}
      onSend={(text) => {
        void send(text)
      }}
      onNewChat={() => {
        setConversationId(null)
        setActiveConversationId(null)
        setMessages([])
        setError(null)
        setDraft("")
      }}
      onSelectConversation={(id) => {
        void selectConversation(id)
      }}
      onRetry={() => {
        setError(null)
        setListAttempt((n) => n + 1)
      }}
    />
  )
}
