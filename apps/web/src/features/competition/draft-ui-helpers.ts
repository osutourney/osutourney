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

export function activePlayPhase(draft: NodeDraft | null): DraftStep | undefined {
  const step = draft?.phases.find((phase) => phase.status === "active")
  if (step && (step.type === "play" || step.type === "tiebreaker")) return step
  return undefined
}

export function skipDraftForFormat(format: string | undefined): boolean {
  return format === "qualifier" || format === "play_all"
}