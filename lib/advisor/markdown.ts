/**
 * Small markdown subset for Advisor replies.
 * Output is a data tree rendered as React text nodes — no HTML parsing,
 * so script and style tags in the model text stay inert.
 */

export type MdInline =
  | { type: "text"; text: string }
  | { type: "strong"; children: MdInline[] }
  | { type: "em"; children: MdInline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: MdInline[] }

export type MdBlock =
  | { type: "paragraph"; children: MdInline[] }
  | { type: "heading"; level: 1 | 2 | 3; children: MdInline[] }
  | { type: "list"; ordered: boolean; items: MdInline[][] }
  | { type: "code"; text: string }
  | { type: "quote"; children: MdInline[] }

/** http(s), mailto, or a same-origin path. javascript: and data: are rejected. */
export function safeAdvisorHref(raw: string): string | null {
  const href = raw.trim()
  if (!href) return null
  if (href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\")) {
    return href
  }
  try {
    const url = new URL(href)
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return url.toString()
    }
  } catch {
    return null
  }
  return null
}

function parseInline(input: string): MdInline[] {
  const out: MdInline[] = []
  let buf = ""
  const flush = () => {
    if (!buf) return
    out.push({ type: "text", text: buf })
    buf = ""
  }

  for (let i = 0; i < input.length; ) {
    if (input[i] === "`") {
      const end = input.indexOf("`", i + 1)
      if (end > i + 1) {
        flush()
        out.push({ type: "code", text: input.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }

    if (input[i] === "[") {
      const close = input.indexOf("]", i + 1)
      if (close > i && input[close + 1] === "(") {
        const hrefEnd = input.indexOf(")", close + 2)
        if (hrefEnd > close + 2) {
          const href = safeAdvisorHref(input.slice(close + 2, hrefEnd))
          const label = input.slice(i + 1, close)
          flush()
          if (href) {
            out.push({ type: "link", href, children: parseInline(label) })
          } else {
            out.push(...parseInline(label))
          }
          i = hrefEnd + 1
          continue
        }
      }
    }

    if (input.startsWith("**", i) || input.startsWith("__", i)) {
      const marker = input.slice(i, i + 2)
      const end = input.indexOf(marker, i + 2)
      if (end > i + 2) {
        flush()
        out.push({ type: "strong", children: parseInline(input.slice(i + 2, end)) })
        i = end + 2
        continue
      }
    }

    if ((input[i] === "*" || input[i] === "_") && input[i + 1] !== input[i]) {
      const marker = input[i]
      const end = input.indexOf(marker, i + 1)
      if (end > i + 1 && input[end + 1] !== marker) {
        flush()
        out.push({ type: "em", children: parseInline(input.slice(i + 1, end)) })
        i = end + 1
        continue
      }
    }

    buf += input[i]
    i += 1
  }

  flush()
  return out
}

function isBlank(line: string): boolean {
  return line.trim() === ""
}

function headingOf(line: string): { level: 1 | 2 | 3; text: string } | null {
  const match = /^(#{1,3})\s+(\S.*)$/.exec(line.trim())
  if (!match) return null
  return { level: match[1].length as 1 | 2 | 3, text: match[2] }
}

function listItem(line: string, ordered: boolean): string | null {
  const match = ordered
    ? /^\s*\d+\.\s+(\S.*)$/.exec(line)
    : /^\s*[-*]\s+(\S.*)$/.exec(line)
  return match ? match[1] : null
}

export function parseAdvisorMarkdown(source: string): MdBlock[] {
  const normalised = source.replace(/\r\n/g, "\n")
  const blocks: MdBlock[] = []
  const fence = /```[^\n]*\n([\s\S]*?)```/g
  let cursor = 0
  let match: RegExpExecArray | null

  const pushText = (chunk: string) => {
    const lines = chunk.split("\n")
    let i = 0
    while (i < lines.length) {
      if (isBlank(lines[i])) {
        i += 1
        continue
      }

      const heading = headingOf(lines[i])
      if (heading) {
        blocks.push({
          type: "heading",
          level: heading.level,
          children: parseInline(heading.text),
        })
        i += 1
        continue
      }

      if (/^\s*>\s?/.test(lines[i])) {
        const quoted: string[] = []
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoted.push(lines[i].replace(/^\s*>\s?/, ""))
          i += 1
        }
        blocks.push({ type: "quote", children: parseInline(quoted.join(" ")) })
        continue
      }

      const unordered = listItem(lines[i], false)
      const ordered = unordered == null ? listItem(lines[i], true) : null
      if (unordered != null || ordered != null) {
        const isOrdered = ordered != null
        const items: MdInline[][] = []
        while (i < lines.length) {
          const item = listItem(lines[i], isOrdered)
          if (item == null) break
          items.push(parseInline(item))
          i += 1
        }
        blocks.push({ type: "list", ordered: isOrdered, items })
        continue
      }

      const para: string[] = []
      while (
        i < lines.length &&
        !isBlank(lines[i]) &&
        !headingOf(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        listItem(lines[i], false) == null &&
        listItem(lines[i], true) == null
      ) {
        para.push(lines[i].trim())
        i += 1
      }
      if (para.length) {
        blocks.push({ type: "paragraph", children: parseInline(para.join(" ")) })
      }
    }
  }

  while ((match = fence.exec(normalised))) {
    pushText(normalised.slice(cursor, match.index))
    blocks.push({ type: "code", text: match[1].replace(/\n$/, "") })
    cursor = match.index + match[0].length
  }
  pushText(normalised.slice(cursor))
  return blocks
}
