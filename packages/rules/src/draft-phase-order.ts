import { type DraftSide } from './node-draft.js';

export type DraftPhaseOrder = "abba" | "abab" | "winner_first" | "loser_first" | "fixed"

export const otherSide = (side: DraftSide): DraftSide => (side === "red" ? "blue" : "red")

/**
 * Sides for `countPerSide * 2` protect/ban actions. Mirrors autoreferee `expandSideOrder`
 * so the manual rundown and IRC referee agree.
 */
export function expandSideOrder(
  order: DraftPhaseOrder,
  countPerSide: number,
  firstSide: DraftSide,
  rollWinner: DraftSide = firstSide,
): DraftSide[] {
  const other = otherSide(firstSide)
  const total = countPerSide * 2
  const out: DraftSide[] = []

  if (order === "fixed") {
    for (let i = 0; i < countPerSide; i++) out.push(firstSide)
    for (let i = 0; i < countPerSide; i++) out.push(other)
    return out
  }

  if (order === "winner_first" || order === "loser_first") {
    const lead = order === "winner_first" ? rollWinner : otherSide(rollWinner)
    for (let i = 0; i < total; i++) out.push(i % 2 === 0 ? lead : otherSide(lead))
    return out
  }

  for (let i = 0; i < total; i++) {
    if (order === "abab") {
      out.push(i % 2 === 0 ? firstSide : other)
      continue
    }
    // ABBA: A B B A A B B A ...
    const pair = Math.floor(i / 2)
    const within = i % 2
    out.push(
      pair % 2 === 0
        ? within === 0
          ? firstSide
          : other
        : within === 0
          ? other
          : firstSide,
    )
  }
  return out
}
