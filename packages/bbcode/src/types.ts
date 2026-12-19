import type { ReactNode } from "react"

export type TextNode = { type: "text"; value: string }

export type TagNode = {
  type: "tag"
  /** Lowercase tag name, e.g. `b`, `url`, `*`. */
  name: string
  /** Value of `[name=arg]`. */
  arg?: string
  /** Extra `key=value` pairs, e.g. `[button action=save]`. Keys are lowercase. */
  attrs: Record<string, string>
  children: AstNode[]
}

export type AstNode = TextNode | TagNode

export type RootNode = {
  type: "root"
  children: AstNode[]
  /** True when a limit (source size, depth, node count) caused content to be cut or flattened. */
  truncated: boolean
}

export type RenderContext = {
  node: TagNode
  /** Already rendered children. */
  children: ReactNode
  /** Plain text of the subtree (tags stripped). */
  text: string
  key: string
  /** Renders arbitrary nodes (for tags that need custom child handling). */
  renderNodes: (nodes: AstNode[], keyPrefix?: string) => ReactNode
}

export type TagDefinition = {
  /** Lowercase name; `[a-z0-9*]+`. */
  name: string
  /** Contents are kept as one literal text node (no nested parsing), e.g. `code`. */
  raw?: boolean
  /** No closing tag and no children, e.g. `hr`. */
  void?: boolean
  /** Opening this tag implicitly closes an open tag of the same name (list items). */
  autoCloseSibling?: boolean
  render: (ctx: RenderContext) => ReactNode
}

export type ParseLimits = {
  maxSourceLength: number
  maxDepth: number
  maxNodes: number
}
