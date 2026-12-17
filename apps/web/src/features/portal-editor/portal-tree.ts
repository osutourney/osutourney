import type { PortalBlockDto } from "@osutourney/contracts"

export type BlockDropLocation = {
  parentId: string | null
  index: number
}

export type BlockPath = {
  parentId: string | null
  index: number
  block: PortalBlockDto
}

function childrenOf(block: PortalBlockDto): PortalBlockDto[] {
  return (block.type === "box" || block.type === "collection" || block.type === "form")
    && Array.isArray(block.children)
    ? block.children
    : []
}

/** Make block ids unique within a page so a strict portal schema can load the editor. */
export function uniquifyPortalPages(pages: unknown): unknown {
  if (!Array.isArray(pages)) return pages
  return pages.map((page) => {
    if (!page || typeof page !== "object" || Array.isArray(page)) return page
    const record = page as Record<string, unknown>
    const seen = new Set<string>()
    const walk = (blocks: unknown): unknown => {
      if (!Array.isArray(blocks)) return blocks
      return blocks.map((block, index) => {
        if (!block || typeof block !== "object" || Array.isArray(block)) return block
        const next = { ...(block as Record<string, unknown>) }
        const rawId = typeof next.id === "string" && next.id.trim() ? next.id.trim() : `block-${index}`
        let id = rawId
        let n = 0
        while (seen.has(id)) {
          id = `${rawId}-${index}-${n}`
          n += 1
        }
        seen.add(id)
        next.id = id
        if (Array.isArray(next.children)) next.children = walk(next.children)
        return next
      })
    }
    return { ...record, blocks: walk(record.blocks) }
  })
}

export function findBlock(tree: PortalBlockDto[], id: string): BlockPath | null {
  for (let index = 0; index < tree.length; index += 1) {
    const block = tree[index]
    if (!block) continue
    if (block.id === id) return { parentId: null, index, block }
    const nested = findBlockInParent(block, id)
    if (nested) return nested
  }
  return null
}

function findBlockInParent(parent: PortalBlockDto, id: string): BlockPath | null {
  const children = childrenOf(parent)
  for (let index = 0; index < children.length; index += 1) {
    const block = children[index]
    if (!block) continue
    if (block.id === id) return { parentId: parent.id, index, block }
    const nested = findBlockInParent(block, id)
    if (nested) return nested
  }
  return null
}

export function containsBlock(tree: PortalBlockDto[], ancestorId: string, candidateId: string): boolean {
  const ancestor = findBlock(tree, ancestorId)
  if (!ancestor) return false
  if (ancestor.block.id === candidateId) return true
  return Boolean(findBlockInParent(ancestor.block, candidateId))
}

export function mapTree(
  tree: PortalBlockDto[],
  mapper: (block: PortalBlockDto) => PortalBlockDto,
): PortalBlockDto[] {
  return tree.map((block) => {
    const next = mapper(block)
    if (next.type === "box" || next.type === "collection") {
      return {
        ...next,
        children: mapTree(childrenOf(next), mapper),
      }
    }
    return next
  })
}

export function updateBlock(
  tree: PortalBlockDto[],
  id: string,
  updater: (block: PortalBlockDto) => PortalBlockDto,
): PortalBlockDto[] {
  return tree.map((block) => {
    if (block.id === id) return updater(block)
    if (block.type === "box" || block.type === "collection") {
      return {
        ...block,
        children: updateBlock(childrenOf(block), id, updater),
      }
    }
    return block
  })
}

export function removeBlock(tree: PortalBlockDto[], id: string): PortalBlockDto[] {
  const next: PortalBlockDto[] = []
  for (const block of tree) {
    if (block.id === id) continue
    if (block.type === "box" || block.type === "collection") {
      next.push({
        ...block,
        children: removeBlock(childrenOf(block), id),
      })
      continue
    }
    next.push(block)
  }
  return next
}

function insertIntoList(
  list: PortalBlockDto[],
  index: number,
  block: PortalBlockDto,
): PortalBlockDto[] {
  const next = [...list]
  const at = Math.max(0, Math.min(index, next.length))
  next.splice(at, 0, block)
  return next
}

export function insertBlock(
  tree: PortalBlockDto[],
  parentId: string | null,
  index: number,
  block: PortalBlockDto,
): PortalBlockDto[] {
  if (parentId == null) return insertIntoList(tree, index, block)
  return updateBlock(tree, parentId, (parent) => {
    if (parent.type !== "box") return parent
    return {
      ...parent,
      children: insertIntoList(childrenOf(parent), index, block),
    }
  })
}

export function moveBlock(
  tree: PortalBlockDto[],
  sourceId: string,
  target: BlockDropLocation,
): PortalBlockDto[] {
  const source = findBlock(tree, sourceId)
  if (!source) return tree
  if (
    (source.block.type === "box" || source.block.type === "collection")
    && target.parentId
  ) {
    if (source.block.id === target.parentId || containsBlock(tree, source.block.id, target.parentId)) {
      return tree
    }
  }

  let next = removeBlock(tree, sourceId)
  let index = target.index
  if (source.parentId === target.parentId && source.index < target.index) {
    index -= 1
  }
  next = insertBlock(next, target.parentId, index, source.block)
  return next
}

export function cloneBlockDeep(
  block: PortalBlockDto,
  newId: (prefix: string) => string,
): PortalBlockDto {
  const next = {
    ...block,
    id: newId("block"),
    props: { ...asRecord(block.props) },
    style: { ...asRecord(block.style) },
  } as PortalBlockDto
  if (block.type === "box" || block.type === "collection") {
    next.children = childrenOf(block).map((child) => cloneBlockDeep(child, newId))
  } else {
    delete (next as { children?: PortalBlockDto[] }).children
  }
  return next
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
}

export function flattenBlocks(tree: PortalBlockDto[]): PortalBlockDto[] {
  const out: PortalBlockDto[] = []
  const walk = (list: PortalBlockDto[]) => {
    for (const block of list) {
      out.push(block)
      if (block.type === "box" || block.type === "collection") walk(childrenOf(block))
    }
  }
  walk(tree)
  return out
}

/** Ancestors + selected block (root → leaf) for breadcrumb / layers sync. */
export function blockTrail(tree: PortalBlockDto[], id: string): PortalBlockDto[] {
  const walk = (list: PortalBlockDto[], trail: PortalBlockDto[]): PortalBlockDto[] | null => {
    for (const block of list) {
      const next = [...trail, block]
      if (block.id === id) return next
      if (block.type === "box" || block.type === "collection") {
        const found = walk(childrenOf(block), next)
        if (found) return found
      }
    }
    return null
  }
  return walk(tree, []) ?? []
}

export function siblingMove(
  tree: PortalBlockDto[],
  id: string,
  direction: -1 | 1,
): PortalBlockDto[] {
  const found = findBlock(tree, id)
  if (!found) return tree
  const targetIndex = found.index + direction
  if (targetIndex < 0) return tree
  return moveBlock(tree, id, { parentId: found.parentId, index: direction > 0 ? targetIndex + 1 : targetIndex })
}
