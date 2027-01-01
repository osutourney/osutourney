import type { TeamDraftPlayer, TeamDraftView } from '@osutourney/contracts/team-draft';

/** Whole seconds left on the turn, by the clock of the server. */
export function secondsLeft(endsAt: string, clockOffset: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((Date.parse(endsAt) - now - clockOffset) / 1000))
}

/** "1:05" */
export function clockLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

/** "T1 · BWS #812 · 1,850": what a captain compares players by. */
export function playerFacts(player: Pick<TeamDraftPlayer, "tier" | "rank" | "bws" | "rating">): string {
  const rank = (value: number) => `#${value.toLocaleString("en-US")}`
  const plainRank = player.rank != null ? rank(player.rank) : null
  return [
    player.tier,
    player.bws != null ? `BWS ${rank(player.bws)}` : plainRank,
    player.rating != null ? player.rating.toLocaleString("en-US") : null,
  ].filter(Boolean).join(" · ") || "—"
}

/** The draft to open: the one asked for, else the one being played, else the latest. */
export function defaultDraft<T extends { id: number; status: string }>(drafts: readonly T[], wanted?: string | null): T | null {
  return drafts.find((draft) => String(draft.id) === wanted)
    ?? drafts.find((draft) => draft.status === "live" || draft.status === "paused" || draft.status === "review")
    ?? drafts[0]
    ?? null
}

/** Seats of the next turns, after the current one. */
export function upcomingSeats(draft: Pick<TeamDraftView, "sequence" | "picks">, count: number): number[] {
  return draft.sequence.slice(draft.picks.length + 1, draft.picks.length + 1 + count)
}
