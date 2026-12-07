"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { parseAdvisorMarkdown, type MdBlock, type MdInline } from "@/lib/advisor/markdown"

function InlineView({ nodes }: { nodes: MdInline[] }): ReactNode {
  return nodes.map((node, index) => {
    const key = `${node.type}-${index}`
    if (node.type === "text") return <span key={key}>{node.text}</span>
    if (node.type === "strong") {
      return (
        <strong key={key} className="font-semibold text-foreground">
          <InlineView nodes={node.children} />
        </strong>
      )
    }
    if (node.type === "em") {
      return (
        <em key={key}>
          <InlineView nodes={node.children} />
        </em>
      )
    }
    if (node.type === "code") {
      return (
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {node.text}
        </code>
      )
    }
    const className = "text-primary underline underline-offset-2"
    if (node.href.startsWith("/")) {
      return (
        <Link key={key} href={node.href} className={className}>
          <InlineView nodes={node.children} />
        </Link>
      )
    }
    return (
      <a key={key} href={node.href} target="_blank" rel="noopener noreferrer" className={className}>
        <InlineView nodes={node.children} />
      </a>
    )
  })
}

function BlockView({ block }: { block: MdBlock }) {
  if (block.type === "heading") {
    const className =
      block.level === 1
        ? "text-base font-semibold text-foreground"
        : "text-sm font-semibold text-foreground"
    if (block.level === 1) {
      return (
        <h3 className={className}>
          <InlineView nodes={block.children} />
        </h3>
      )
    }
    return (
      <h4 className={className}>
        <InlineView nodes={block.children} />
      </h4>
    )
  }
  if (block.type === "list") {
    const ListTag = block.ordered ? "ol" : "ul"
    return (
      <ListTag className={block.ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}>
        {block.items.map((item, index) => (
          <li key={index}>
            <InlineView nodes={item} />
          </li>
        ))}
      </ListTag>
    )
  }
  if (block.type === "code") {
    return (
      <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs text-foreground">
        {block.text}
      </pre>
    )
  }
  if (block.type === "quote") {
    return (
      <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">
        <InlineView nodes={block.children} />
      </blockquote>
    )
  }
  return (
    <p>
      <InlineView nodes={block.children} />
    </p>
  )
}

/** Renders Advisor markdown as elements. Model HTML is never interpreted. */
export function AdvisorMarkdown({ source, className }: { source: string; className?: string }) {
  const blocks = parseAdvisorMarkdown(source)
  if (blocks.length === 0) {
    return <p className={className}>{source}</p>
  }
  return (
    <div className={className ?? "space-y-2 text-sm leading-relaxed text-foreground"}>
      {blocks.map((block, index) => (
        <BlockView key={`${block.type}-${index}`} block={block} />
      ))}
    </div>
  )
}
