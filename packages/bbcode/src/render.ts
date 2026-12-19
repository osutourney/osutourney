import { Fragment, createElement, type ReactNode } from "react"
import type { TagRegistry } from "./registry.js"
import type { AstNode, RootNode, TagNode } from "./types.js"

export function plainText(nodes: AstNode[]): string {
  let out = ""
  for (const n of nodes) out += n.type === "text" ? n.value : plainText(n.children)
  return out
}

function literalTag(node: TagNode, children: ReactNode, key: string): ReactNode {
  const arg = node.arg !== undefined ? `=${node.arg}` : ""
  return createElement(Fragment, { key }, `[${node.name}${arg}]`, children, `[/${node.name}]`)
}

/**
 * Renders an AST to React elements. Text goes through React's escaping; there
 * is no raw HTML injection path. Tags missing from the registry render as
 * literal text.
 */
export function renderToReact(ast: RootNode | AstNode[], registry: TagRegistry): ReactNode {
  const renderNodes = (nodes: AstNode[], prefix = ""): ReactNode[] =>
    nodes.map((node, i) => {
      const key = `${prefix}${i}`
      if (node.type === "text") return createElement(Fragment, { key }, node.value)
      const def = registry.get(node.name)
      const children = renderNodes(node.children, `${key}.`)
      if (!def) return literalTag(node, children, key)
      return def.render({
        node,
        children,
        text: plainText(node.children),
        key,
        renderNodes,
      })
    })
  return createElement(Fragment, null, ...renderNodes(Array.isArray(ast) ? ast : ast.children))
}
