import { sanitizePlainText } from "@osutourney/contracts"
import { createElement, Fragment, type ReactNode } from "react"

export type RichTextNode =
  | { type: "text"; value: string }
  | { type: "bold" | "italic" | "underline" | "strike" | "code"; children: RichTextNode[] }
  | { type: "link"; href: string; children: RichTextNode[] }

const SAFE_HREF = /^https?:\/\//i

/** Escape markdown delimiters that appear in plain text after HTML strip. */
export function sanitizePortalRichText(value: unknown, max = 20_000): string {
  return sanitizePlainText(value, max)
}

function parseInline(input: string): RichTextNode[] {
  const nodes: RichTextNode[] = []
  let i = 0
  let buffer = ""

  const flush = () => {
    if (!buffer) return
    nodes.push({ type: "text", value: buffer })
    buffer = ""
  }

  while (i < input.length) {
    const rest = input.slice(i)

    if (rest.startsWith("**") || rest.startsWith("__")) {
      const delim = rest.startsWith("**") ? "**" : "__"
      const close = input.indexOf(delim, i + 2)
      if (close !== -1) {
        flush()
        const inner = input.slice(i + 2, close)
        nodes.push({
          type: delim === "**" ? "bold" : "underline",
          children: parseInline(inner),
        })
        i = close + 2
        continue
      }
    }

    if (rest.startsWith("~~")) {
      const close = input.indexOf("~~", i + 2)
      if (close !== -1) {
        flush()
        nodes.push({ type: "strike", children: parseInline(input.slice(i + 2, close)) })
        i = close + 2
        continue
      }
    }

    if (rest.startsWith("*") && !rest.startsWith("**")) {
      const close = input.indexOf("*", i + 1)
      if (close !== -1) {
        flush()
        nodes.push({ type: "italic", children: parseInline(input.slice(i + 1, close)) })
        i = close + 1
        continue
      }
    }

    if (rest.startsWith("`")) {
      const close = input.indexOf("`", i + 1)
      if (close !== -1) {
        flush()
        nodes.push({ type: "code", children: [{ type: "text", value: input.slice(i + 1, close) }] })
        i = close + 1
        continue
      }
    }

    const linkMatch = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/)
    if (linkMatch) {
      const [, label, hrefRaw] = linkMatch
      const href = hrefRaw ?? ""
      if (SAFE_HREF.test(href)) {
        flush()
        nodes.push({
          type: "link",
          href: href.slice(0, 2048),
          children: parseInline(label ?? ""),
        })
        i += linkMatch[0].length
        continue
      }
    }

    buffer += input[i]
    i += 1
  }

  flush()
  return nodes
}

/** Parse Discord/WhatsApp-lite markdown into a typed AST (no HTML). */
export function parsePortalRichText(source: string): RichTextNode[] {
  if (!source) return []
  const paragraphs = source.split(/\n/)
  const out: RichTextNode[] = []
  paragraphs.forEach((line, index) => {
    if (index > 0) out.push({ type: "text", value: "\n" })
    out.push(...parseInline(line))
  })
  return out
}

function renderNodes(nodes: RichTextNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`
    switch (node.type) {
      case "text":
        return node.value.includes("\n")
          ? node.value.split("\n").map((part, partIndex, parts) => (
              <Fragment key={`${key}-${partIndex}`}>
                {part}
                {partIndex < parts.length - 1 ? <br /> : null}
              </Fragment>
            ))
          : <Fragment key={key}>{node.value}</Fragment>
      case "bold":
        return <strong key={key}>{renderNodes(node.children, key)}</strong>
      case "italic":
        return <em key={key}>{renderNodes(node.children, key)}</em>
      case "underline":
        return <u key={key}>{renderNodes(node.children, key)}</u>
      case "strike":
        return <s key={key}>{renderNodes(node.children, key)}</s>
      case "code":
        return <code key={key} className="portal-rich-code">{renderNodes(node.children, key)}</code>
      case "link":
        return (
          <a
            key={key}
            className="portal-rich-link"
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {renderNodes(node.children, key)}
          </a>
        )
      default:
        return null
    }
  })
}

/** Render sanitized markdown-lite as React elements (no HTML injection). */
export function PortalRichText({ text }: { text: string }) {
  const nodes = parsePortalRichText(text)
  if (!nodes.length) return null
  return createElement(Fragment, null, ...renderNodes(nodes, "rt"))
}

/** Wrap selection in markdown markers (editor helper). */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after = before,
): { value: string; selectionStart: number; selectionEnd: number } {
  const selected = value.slice(start, end)
  const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`
  return {
    value: next,
    selectionStart: start + before.length,
    selectionEnd: start + before.length + selected.length,
  }
}
