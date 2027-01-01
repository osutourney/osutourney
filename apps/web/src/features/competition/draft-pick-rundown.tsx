"use client"

import { Badge, Button, SlotChip, Stack, Text, Toolbar } from "@osutourney/ui"
import type { DraftEntry, DraftSide, NodeDraft } from "@/features/competition/node-utils"
import { activePlayPhase } from "@/features/competition/draft-ui-helpers"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

function playPhasesForPicks(draft: NodeDraft) {
  return draft.phases.filter((p) => p.type === "play" || p.type === "tiebreaker")
}

export function DraftPickRundown({
  draft,
  redLabel,
  blueLabel,
  busy,
  locked,
  mapWinners,
  slotColors,
  onPlayWinner,
}: {
  draft: NodeDraft
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  /** beatmap_id → winning draft side (from scores or replay). */
  mapWinners?: Map<number, DraftSide>
  slotColors?: Record<string, string> | null
  onPlayWinner: (winner: DraftSide) => void
}) {
  const { t } = useSiteI18n()
  const plays = playPhasesForPicks(draft)
  const activePlay = activePlayPhase(draft)
  const sideName = (side: DraftSide) => (side === "red" ? redLabel : blueLabel)

  if (draft.picks.length === 0) {
    return null
  }

  return (
    <Stack spacing="tight" className="draft-pick-rundown">
      <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.results.rundown")}</Text>
      {draft.picks.map((pick: DraftEntry, index) => {
        const slot = pick.slot ?? String(pick.beatmap_id ?? "?")
        const play = plays[index]
        const bmId = pick.beatmap_id
        const isActive =
          play &&
          play.status === "active" &&
          activePlay?.index === play.index &&
          !locked
        const playedSide = play?.status === "done" && play.side ? play.side : undefined
        const winner = bmId != null && mapWinners?.get(bmId) ? mapWinners.get(bmId) : playedSide

        return (
          <div key={`${slot}-${index}`} className="draft-pick-rundown__row">
            <Text>
              <SlotChip slot={slot} colors={slotColors} size="xs" />
              <Text muted> · {sideName(pick.side)}</Text>
            </Text>
            {isActive ? (
              <Toolbar>
                {(["red", "blue"] as const).map((side) => (
                  <Button
                    key={side}
                    size="sm"
                    loading={busy}
                    onClick={() => onPlayWinner(side)}
                  >
                    {t("dashboard:competitionFlow.rundown.wins", {
                      team: sideName(side),
                    })}
                  </Button>
                ))}
              </Toolbar>
            ) : null}
            {!isActive && winner ? <Badge variant="outline">{sideName(winner)}</Badge> : null}
            {!isActive && !winner && play?.status === "done" ? <Text muted>—</Text> : null}
            {!isActive && !winner && play?.status !== "done" ? (
              <Text muted>{t("dashboard:referee.pickPending")}</Text>
            ) : null}
          </div>
        )
      })}
    </Stack>
  )
}