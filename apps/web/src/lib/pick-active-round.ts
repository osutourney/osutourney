/** Competition / catalog round fields used to pick a default workspace round. */
export type PickableRound = {
  id?: string | number
  index?: string | number
  status?: string
  enabled?: boolean
}

function roundOrder(round: PickableRound) {
  return Number(round.index) || 0
}

function isEnabled(round: PickableRound) {
  return round.enabled !== false
}

/**
 * Active/most-recent competition round:
 * ongoing (enabled) → latest finished (enabled) → first enabled pending.
 */
export function pickActiveOrRecentRound<T extends PickableRound>(rounds: T[]): T | null {
  if (!rounds.length) return null
  const enabled = rounds.filter(isEnabled)
  const pool = enabled.length ? enabled : rounds
  const sorted = [...pool].sort((a, b) => roundOrder(a) - roundOrder(b))

  const ongoing = sorted.find((round) => String(round.status ?? "").toLowerCase() === "ongoing")
  if (ongoing) return ongoing

  const finished = sorted.filter(
    (round) => String(round.status ?? "").toLowerCase() === "finished",
  )
  if (finished.length) return finished[finished.length - 1]!

  return sorted[0] ?? null
}

/** Match a workspace round (`round_id`) to a competition round id. */
export function matchWorkspaceRoundByEditionId<T extends { round_id: string }>(
  items: T[],
  editionRoundId: string | number | null | undefined,
): T | null {
  if (editionRoundId == null || editionRoundId === "" || !items.length) return null
  const needle = String(editionRoundId)
  return items.find((row) => row.round_id === needle) ?? null
}
