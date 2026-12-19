import { coreRegistry } from "./core-tags.js"
import type { TagRegistry } from "./registry.js"
import type { AstNode, ParseLimits, RootNode, TagNode } from "./types.js"

export const DEFAULT_LIMITS: ParseLimits = {
  maxSourceLength: 64 * 1024,
  maxDepth: 24,
  maxNodes: 5000,
}

export type ParseOptions = {
  registry?: TagRegistry
  limits?: Partial<ParseLimits>
}

const TAG_RE = /\[(\/)?([a-zA-Z0-9*]{1,32})([=\s][^\][\n]{0,1024})?\]/y
const NEXT_ATTR = /\s+[a-z][a-z0-9_-]*=/i
const ATTR_RE = /([a-z][a-z0-9_-]*)=(?:"([^"]*)"|'([^']*)'|(\S*))/gi

function unquote(value: string): string {
  const v = value.trim()
  const q = v[0]
  if ((q === '"' || q === "'") && v.length >= 2 && v.endsWith(q)) return v.slice(1, -1)
  return v
}

function parseAttrs(rest: string | undefined): { arg?: string; attrs: Record<string, string> } {
  const attrs: Record<string, string> = {}
  if (!rest) return { attrs }
  let arg: string | undefined
  let tail = rest
  if (rest.startsWith("=")) {
    const body = rest.slice(1)
    const m = NEXT_ATTR.exec(body)
    const argEnd = m ? m.index : body.length
    arg = unquote(body.slice(0, argEnd))
    tail = body.slice(argEnd)
  }
  for (const m of tail.matchAll(ATTR_RE)) {
    attrs[m[1]!.toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ""
  }
  return arg === undefined ? { attrs } : { arg, attrs }
}

/**
 * Tolerant BBCode parser. Never throws: unknown tags, stray closers and
 * malformed markup become literal text; unclosed tags are closed at the end.
 */
export function parse(source: string, options: ParseOptions = {}): RootNode {
  const registry = options.registry ?? coreRegistry
  const limits: ParseLimits = { ...DEFAULT_LIMITS, ...options.limits }
  let truncated = false

  let src = source
  if (src.length > limits.maxSourceLength) {
    src = src.slice(0, limits.maxSourceLength)
    truncated = true
  }
  const lower = src.toLowerCase()

  const root: RootNode = { type: "root", children: [], truncated: false }
  const stack: TagNode[] = []
  const demoted = new Map<string, number>()
  let nodeCount = 0
  let stopped = false

  const container = (): AstNode[] => (stack.length ? stack[stack.length - 1]!.children : root.children)

  const addText = (value: string): void => {
    if (!value || stopped) return
    const list = container()
    const last = list[list.length - 1]
    if (last?.type === "text") {
      last.value += value
      return
    }
    if (nodeCount >= limits.maxNodes) {
      stopped = truncated = true
      return
    }
    nodeCount++
    list.push({ type: "text", value })
  }

  const addTag = (node: TagNode): boolean => {
    if (nodeCount >= limits.maxNodes) {
      stopped = truncated = true
      return false
    }
    nodeCount++
    container().push(node)
    return true
  }

  let pos = 0
  while (pos < src.length && !stopped) {
    const next = src.indexOf("[", pos)
    if (next === -1) {
      addText(src.slice(pos))
      break
    }
    addText(src.slice(pos, next))
    TAG_RE.lastIndex = next
    const m = TAG_RE.exec(src)
    if (!m) {
      addText("[")
      pos = next + 1
      continue
    }
    const [whole, closing, rawName, rest] = m
    const name = rawName!.toLowerCase()
    const def = registry.get(name)
    pos = next + whole.length

    if (!def) {
      addText(whole)
      continue
    }

    if (closing) {
      if (def.void) {
        addText(whole)
        continue
      }
      const skipped = demoted.get(name) ?? 0
      if (skipped > 0) {
        demoted.set(name, skipped - 1)
        addText(whole)
        continue
      }
      let idx = -1
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i]!.name === name) {
          idx = i
          break
        }
      }
      if (idx === -1) addText(whole)
      else stack.length = idx
      continue
    }

    if (def.autoCloseSibling && stack[stack.length - 1]?.name === name) stack.pop()

    if (stack.length >= limits.maxDepth) {
      truncated = true
      if (!def.void) demoted.set(name, (demoted.get(name) ?? 0) + 1)
      addText(whole)
      continue
    }

    const { arg, attrs } = parseAttrs(rest)
    const node: TagNode = { type: "tag", name, attrs, children: [] }
    if (arg !== undefined) node.arg = arg
    if (!addTag(node)) break

    if (def.void) continue
    if (def.raw) {
      const end = lower.indexOf(`[/${name}]`, pos)
      const body = src.slice(pos, end === -1 ? src.length : end)
      if (body) {
        nodeCount++
        node.children.push({ type: "text", value: body })
      }
      pos = end === -1 ? src.length : end + name.length + 3
      continue
    }
    stack.push(node)
  }

  root.truncated = truncated
  return root
}
