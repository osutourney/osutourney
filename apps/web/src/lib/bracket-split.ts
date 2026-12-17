type NodeLinks = {
  id: string
  next_node_id?: string | null
  loser_next_node_id?: string | null
}

/**
 * Splits a double-elimination tree into its upper and lower bracket. The lower
 * bracket is every node that receives a loser, plus everything those nodes feed.
 * A single-elimination tree has no lower bracket.
 */
export function splitBracketNodes<T extends NodeLinks>(nodes: T[]): { upper: T[]; lower: T[] } {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const lowerIds = new Set<string>()

  const visit = (id: string | null | undefined) => {
    if (!id || lowerIds.has(id) || !byId.has(id)) return
    lowerIds.add(id)
    visit(byId.get(id)?.next_node_id)
  }
  for (const node of nodes) visit(node.loser_next_node_id)

  // A node also fed by a winner from the upper bracket (the grand final) is shared: keep it upper.
  for (const node of nodes) {
    const target = node.next_node_id
    if (!target || lowerIds.has(node.id)) continue
    lowerIds.delete(target)
  }

  return {
    upper: nodes.filter((node) => !lowerIds.has(node.id)),
    lower: nodes.filter((node) => lowerIds.has(node.id)),
  }
}
