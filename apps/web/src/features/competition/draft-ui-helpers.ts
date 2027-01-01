import type { DraftEntry, DraftSide, DraftStep, NodeDraft } from "@/features/competition/node-utils"

export type MapUsage = { kind: "protect" | "ban" | "pick"; side: DraftSide }

export function buildDraftUsage(draft: NodeDraft | null): Map<number, MapUsage> {
  const usage = new Map<number, MapUsage>()
  const add = (list: DraftEntry[], kind: MapUsage["kind"]) => {
    for (const entry of list) {
      if (entry.beatmap_id != null) usage.set(entry.beatmap_id, { kind, side: entry.side })
    }
  }
  if (draft) {
    add(draft.protects, "protect")
    add(draft.bans, "ban")
    add(draft.picks, "pick")
  }
  return usage
}

/** Winner recorded on a done `play` phase for this beatmap id, if any. */
export function playWinnerForBeatmap(
  draft: NodeDraft | null,
  beatmapId: number | undefined,
): DraftSide | undefined {
  if (!draft || beatmapId == null) return undefined
  const id = String(beatmapId)
  for (const phase of draft.phases) {
    if (
      (phase.type === "play" || phase.type === "tiebreaker") &&
      phase.status === "done" &&
      String(phase.beatmap_id ?? "") === id &&
      (phase.side === "red" || phase.side === "blue")
    ) {
      return phase.side
    }
  }
  return undefined
}

/** Picks the value that belongs to a draft side, or the fallback when there is no side. */
export function draftSideValue<T, F>(side: DraftSide | undefined, red: T, blue: T, fallback: F): T | F {
  if (side === "red") return red
  if (side === "blue") return blue
  return fallback
}

/** The side with the higher series score; undefined while tied. */
export function draftScoreWinner<T>(score: { red: number; blue: number }, red: T, blue: T): T | undefined {
  if (score.red === score.blue) return undefined
  return score.red > score.blue ? red : blue
}

export function activePlayPhase(draft: NodeDraft | null): DraftStep | undefined {
  const step = draft?.phases.find((phase) => phase.status === "active")
  if (step && (step.type === "play" || step.type === "tiebreaker")) return step
  return undefined
}

export function skipDraftForFormat(format: string | undefined): boolean {
  return format === "qualifier" || format === "play_all"
}