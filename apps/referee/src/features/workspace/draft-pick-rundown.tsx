import { type DraftSide, type NodeDraft } from '@osutourney/contracts/node-draft';
import { Badge, Button, SlotChip, Stack, Text, Toolbar } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"

function playPhasesForPicks(draft: NodeDraft) {
  return draft.phases.filter((p) => p.type === "play" || p.type === "tiebreaker")
}

function activePlayPhase(draft: NodeDraft | null) {
  const step = draft?.phases.find((phase) => phase.status === "active")
  if (step && (step.type === "play" || step.type === "tiebreaker")) return step
  return undefined
}

export function DraftPickRundown({
  t,
  draft,
  redLabel,
  blueLabel,
  busy,
  locked,
  mapWinners,
  onPlayWinner,
}: {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft
  redLabel: string
  blueLabel: string
  busy: boolean
  locked?: boolean
  mapWinners?: Map<number, DraftSide>
  onPlayWinner: (winner: DraftSide) => void
}) {
  const plays = playPhasesForPicks(draft)
  const activePlay = activePlayPhase(draft)
  const sideName = (side: DraftSide) => (side === "red" ? redLabel : blueLabel)

  if (draft.picks.length === 0) return null

  return (
    <Stack spacing="tight" className="ref-pick-rundown">
      <Text style={{ fontWeight: 600 }}>{t("rundownPicks")}</Text>
      {draft.picks.map((pick, index) => {
        const slot = pick.slot ?? String(pick.beatmap_id ?? "?")
        const play = plays[index]
        const bmId = pick.beatmap_id
        const isActive =
          play &&
          play.status === "active" &&
          activePlay?.index === play.index &&
          !locked
        const winner =
          bmId != null && mapWinners?.get(bmId)
            ? mapWinners.get(bmId)
            : play?.status === "done" && play.side
              ? play.side
              : undefined

        return (
          <div key={`${slot}-${index}`} className="ref-pick-rundown__row">
            <Text>
              <SlotChip slot={slot} size="xs" />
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
                    {t("playWins").replace("{team}", sideName(side))}
                  </Button>
                ))}
              </Toolbar>
            ) : winner ? (
              <Badge variant="outline">{sideName(winner)}</Badge>
            ) : play?.status === "done" ? (
              <Text muted>—</Text>
            ) : (
              <Text muted>{t("pickPending")}</Text>
            )}
          </div>
        )
      })}
    </Stack>
  )
}