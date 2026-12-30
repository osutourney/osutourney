import type { View } from "@bbxlang/html"

export type SidebarLink = { label: string; href: string; color?: string; icon?: string; badge?: string }
export type SidebarMenuGroup = { label: string | null; links: SidebarLink[] }

type Node = NonNullable<View["children"]>[number]
type Element = { use?: string; props?: Record<string, unknown>; attrs?: Record<string, unknown>; children?: Node[] }

const element = (node: Node): Element | null =>
  typeof node === "object" && node !== null && !Array.isArray(node) ? (node as Element) : null
const string = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined)
const childrenOf = (node: Node): Node[] => (Array.isArray(node) ? (node.slice(2) as Node[]) : (element(node)?.children ?? []))
const textOf = (node: Node): string => (typeof node === "string" ? node : childrenOf(node).map(textOf).join(""))

function linkOf(node: Element & { children?: Node[] }): SidebarLink | null {
  const href = string(node.attrs?.href) ?? string(node.props?.href)
  const label = (node.children ?? []).map(textOf).join("").trim()
  if (!href || !label || !/^(\/|https?:\/\/)/.test(href)) return null
  const icon = string(node.props?.icon)
  return {
    href,
    label,
    color: string(node.props?.color),
    // Only an icon bbxlang drew; an unknown name leaves the shell's own.
    icon: icon?.startsWith("<svg") ? icon : undefined,
    badge: string(node.props?.badge),
  }
}

/**
 * The menu a sidebar sheet describes: `[menu label=…]` is a section, `[menu-item href color icon]`
 * a link. Anything else in the sheet is layout the sidebar has no room for, and is skipped.
 */
export function readSidebarMenu(view: View): SidebarMenuGroup[] {
  const groups: SidebarMenuGroup[] = []
  let loose: SidebarMenuGroup | null = null
  const visit = (nodes: Node[], group: SidebarMenuGroup | null) => {
    for (const node of nodes) {
      const entry = element(node)
      if (entry?.use === "menu") {
        const section = { label: string(entry.props?.label) ?? null, links: [] }
        groups.push(section)
        loose = null
        visit(entry.children ?? [], section)
      } else if (entry?.use === "menu-item") {
        const link = linkOf(entry)
        if (!link) continue
        let target = group ?? loose
        if (!target) groups.push((target = loose = { label: null, links: [] }))
        target.links.push(link)
      } else {
        visit(childrenOf(node), group)
      }
    }
  }
  visit(view.children ?? [], null)
  return groups.filter((group) => group.links.length > 0)
}
