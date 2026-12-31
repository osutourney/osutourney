/** Minimal node shape needed to lay out a bracket column/slot grid. */
export type BracketLayoutNode = {
  id: string
  index?: number
  next_node_id?: string | null
  loser_next_node_id?: string | null
  /** Edition round name (Ro32, Quarters…) used as the column title. */
  roundLabel?: string | null
  state?: Record<string, unknown>
}

export type BracketLaidOutRound<T extends BracketLayoutNode> = {
  key: string
  label: string
  depth: number
  nodes: Array<T & { slot: number }>
}

export type BracketLayout<T extends BracketLayoutNode> = {
  rounds: Array<BracketLaidOutRound<T>>
  /** Highest leaf-derived slot (inclusive). Used for column height. */
  maxSlot: number
  /** Winner-path edges within this set: feeder → next. */
  edges: Array<{ from: string; to: string }>
  /** Leading empty columns so this half lines up with the full bracket. */
  columnOffset: number
}

export type BracketSlotSource = {
  nodeId: string
  index?: number
  kind: "winner" | "loser"
}

function byIndex<T extends BracketLayoutNode>(a: T, b: T) {
  return (a.index ?? 0) - (b.index ?? 0)
}

/** Prefer the shared edition round name; fall back to Round N / Final. */
export function columnLabel<T extends BracketLayoutNode>(
  columnNodes: T[],
  fallback: string,
): string {
  const counts = new Map<string, number>()
  for (const node of columnNodes) {
    const label = node.roundLabel?.trim()
    if (!label) continue
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  let best = ""
  let bestCount = 0
  for (const [label, count] of counts) {
    if (count <= bestCount) continue
    best = label
    bestCount = count
  }
  return best || fallback
}

function slotOf(state: Record<string, unknown> | undefined, loser: boolean): "home" | "away" | null {
  const raw = loser ? state?.loser_next_slot : state?.next_slot
  return raw === "home" || raw === "away" ? raw : null
}

/**
 * Who feeds each empty side of a node (for TBD labels). Uses preferred slots when
 * set; otherwise fills home then away in feeder index order.
 */
export function resolveSlotSources(
  nodeId: string,
  allNodes: BracketLayoutNode[],
): { home: BracketSlotSource | null; away: BracketSlotSource | null } {
  const feeders = allNodes
    .filter((node) => node.next_node_id === nodeId || node.loser_next_node_id === nodeId)
    .sort(byIndex)

  const assigned: { home: BracketSlotSource | null; away: BracketSlotSource | null } = {
    home: null,
    away: null,
  }
  const pending: BracketSlotSource[] = []

  for (const feeder of feeders) {
    const loser = feeder.loser_next_node_id === nodeId
    const source: BracketSlotSource = {
      nodeId: feeder.id,
      index: feeder.index,
      kind: loser ? "loser" : "winner",
    }
    const preferred = slotOf(feeder.state, loser)
    if (preferred && !assigned[preferred]) {
      assigned[preferred] = source
      continue
    }
    pending.push(source)
  }

  for (const source of pending) {
    if (!assigned.home) assigned.home = source
    else if (!assigned.away) assigned.away = source
  }

  return assigned
}

/** Group matches feed nothing: one column per matchday instead of a tree. */
export function layoutMatchdays<T extends BracketLayoutNode>(nodes: T[]): BracketLayout<T> {
  const days = new Map<number, T[]>()
  for (const node of [...nodes].sort(byIndex)) {
    const day = typeof node.state?.matchday === "number" ? node.state.matchday : 1
    days.set(day, [...(days.get(day) ?? []), node])
  }
  const rounds = [...days.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, list], depth) => ({
      key: `d${day}`,
      label: `${columnLabel(list, "Groups")} ${day}`,
      depth,
      nodes: list.map((node, slot) => ({ ...node, slot })),
    }))
  return {
    rounds,
    maxSlot: Math.max(0, ...rounds.map((round) => round.nodes.length - 1)),
    edges: [],
    columnOffset: 0,
  }
}

/**
 * Columns follow winner links (`next_node_id`) inside `nodes`. When `allNodes` is
 * provided (full bracket), depth also respects loser drops so the losers half can
 * line up under the winners round that feeds it (Ro32 losers → column 0, etc.).
 */
export function layoutBracketTree<T extends BracketLayoutNode>(
  nodes: T[],
  allNodes?: BracketLayoutNode[],
): BracketLayout<T> {
  if (!nodes.length) return { rounds: [], maxSlot: 0, edges: [], columnOffset: 0 }

  const universe = allNodes?.length ? allNodes : nodes
  const ids = new Set(nodes.map((node) => node.id))
  const byId = new Map(nodes.map((node) => [node.id, node]))

  const nextFeedersOf = (id: string): T[] =>
    nodes.filter((node) => node.next_node_id === id).sort(byIndex)

  const depthMemo = new Map<string, number>()
  function depthOf(id: string, stack = new Set<string>()): number {
    if (depthMemo.has(id)) return depthMemo.get(id)!
    if (stack.has(id)) return 0
    stack.add(id)

    const nextFeeders = universe.filter((node) => node.next_node_id === id)
    const loserFeeders = universe.filter((node) => node.loser_next_node_id === id)

    let value = 0
    let has = false
    for (const feeder of nextFeeders) {
      has = true
      value = Math.max(value, depthOf(feeder.id, stack) + 1)
    }
    for (const feeder of loserFeeders) {
      has = true
      // Same column as the winners match that drops the loser (Ro32 under Ro32).
      value = Math.max(value, depthOf(feeder.id, stack))
    }
    if (!has) value = 0

    depthMemo.set(id, value)
    stack.delete(id)
    return value
  }
  for (const node of nodes) depthOf(node.id)

  const slot = new Map<string, number>()
  let nextLeaf = 0

  function assignSlot(id: string, stack = new Set<string>()): number {
    if (slot.has(id)) return slot.get(id)!
    if (stack.has(id)) return 0
    stack.add(id)
    const feeders = nextFeedersOf(id)
    let value: number
    if (!feeders.length) {
      value = nextLeaf
      nextLeaf += 1
    } else {
      const childSlots = feeders.map((feeder) => assignSlot(feeder.id, stack))
      value = (Math.min(...childSlots) + Math.max(...childSlots)) / 2
    }
    slot.set(id, value)
    stack.delete(id)
    return value
  }

  const roots = [...nodes]
    .filter((node) => !node.next_node_id || !ids.has(node.next_node_id))
    .sort(byIndex)
  for (const root of roots) assignSlot(root.id)
  for (const node of [...nodes].sort(byIndex)) {
    if (!slot.has(node.id)) assignSlot(node.id)
  }

  const rawDepths = nodes.map((node) => depthMemo.get(node.id) ?? 0)
  const minDepth = rawDepths.length ? Math.min(...rawDepths) : 0
  const columnOffset = Math.max(0, minDepth)

  const byDepth = new Map<number, Array<T & { slot: number }>>()
  for (const node of nodes) {
    const absolute = depthMemo.get(node.id) ?? 0
    const d = absolute - columnOffset
    const list = byDepth.get(d) ?? []
    list.push({ ...node, slot: slot.get(node.id) ?? 0 })
    byDepth.set(d, list)
  }

  const depths = [...byDepth.keys()].sort((a, b) => a - b)
  const rounds = depths.map((d, i) => {
    const columnNodes = (byDepth.get(d) ?? []).sort(
      (a, b) => a.slot - b.slot || byIndex(a, b),
    )
    const fallback = i === depths.length - 1 ? "Final" : `Round ${i + 1}`
    return {
      key: `r${d}`,
      label: columnLabel(columnNodes, fallback),
      depth: d + columnOffset,
      nodes: columnNodes,
    }
  })

  // Leading spacers so losers columns share the same horizontal index as winners.
  const leading = Array.from({ length: columnOffset }, (_, i) => ({
    key: `pad-${i}`,
    label: "",
    depth: i,
    nodes: [] as Array<T & { slot: number }>,
  }))

  const edges: Array<{ from: string; to: string }> = []
  for (const node of nodes) {
    if (!node.next_node_id || !ids.has(node.next_node_id)) continue
    if (!byId.has(node.next_node_id)) continue
    edges.push({ from: node.id, to: node.next_node_id })
  }

  const maxSlot = Math.max(0, ...[...slot.values()])
  return { rounds: [...leading, ...rounds], maxSlot, edges, columnOffset }
}
