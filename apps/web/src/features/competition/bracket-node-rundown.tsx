"use client"

import { Badge, Button, Stack, Text, Toolbar } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { EntitySelect } from "@/components/entity-select"
import { RefereeMatchSheet } from "@/features/competition/referee-match-sheet"
import { labelOf } from "@/components/resource-list"
import { getLobbyDraft } from "@/features/competition/api"
import { readNodeDraft } from "@/features/competition/node-utils"
import { useLobbyMatch } from "@/features/competition/use-lobby-match"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export { roundDraftRules, useRoundPool } from "@/features/competition/round-pool"

export function BracketNodeRundown({
  editionId,
  lobbies,
  lobbyId,
  onLobbyChange,
  round,
  homeId,
  awayId,
  teamLabel,
  matchIndex,
  finished = false,
  onChanged,
  onGoToLobbies,
}: {
  editionId: string
  lobbies: Record<string, unknown>[]
  lobbyId: string
  onLobbyChange: (lobbyId: string) => void
  round: Record<string, unknown> | null
  homeId: string
  awayId: string
  teamLabel: (id: string) => string
  nodeId?: string
  /** Bracket node index shown as Match N in Discord results. */
  matchIndex?: number | null
  finished?: boolean
  onChanged: () => void
  onGoToLobbies: () => void
}) {
  const { t } = useSiteI18n()

  const draftQuery = useQuery({
    queryKey: ["lobby-draft", lobbyId],
    queryFn: () => getLobbyDraft(lobbyId),
    enabled: Boolean(lobbyId),
  })
  const activeLobby = lobbies.find((lobby) => String(lobby.id) === lobbyId) ?? lobbies[0] ?? null
  const match = useLobbyMatch(activeLobby ? String(activeLobby.id) : "")
  const matchId = String(match.data?.id ?? "")
  const draft = readNodeDraft(draftQuery.data)
  const score = draft?.score ?? { red: 0, blue: 0 }
  const redLabel = homeId ? teamLabel(homeId) : t("dashboard:competitionFlow.sideRed")
  const blueLabel = awayId ? teamLabel(awayId) : t("dashboard:competitionFlow.sideBlue")

  if (lobbies.length === 0) {
    return (
      <Stack spacing="loose">
        <Text muted>{t("dashboard:competitionFlow.rundown.noLobby")}</Text>
        <Toolbar>
          <Button size="sm" onClick={onGoToLobbies}>
            {t("dashboard:competitionFlow.rundown.goLobbies")}
          </Button>
        </Toolbar>
      </Stack>
    )
  }

  return (
    <Stack spacing="tight">
      <Toolbar>
        {lobbies.length > 1 ? (
          <EntitySelect
            size="sm"
            value={lobbyId}
            onValueChange={(next) => next && onLobbyChange(next)}
            options={lobbies.map((lobby) => ({
              value: String(lobby.id),
              label: labelOf(lobby, "Lobby"),
            }))}
          />
        ) : (
          <Text muted>{labelOf(lobbies[0]!, "Lobby")}</Text>
        )}
        <Badge variant="outline">
          {redLabel} {score.red} – {score.blue} {blueLabel}
        </Badge>
      </Toolbar>
      <Text muted>{t("dashboard:competitionFlow.rundown.sidesHint")}</Text>

      {activeLobby ? (
        <RefereeMatchSheet
          lobby={activeLobby}
          lobbyId={String(activeLobby.id)}
          matchId={matchId}
          editionId={editionId}
          round={round}
          homeId={homeId}
          awayId={awayId}
          teamLabel={teamLabel}
          matchIndex={matchIndex}
          finished={finished || draft?.status === "finished"}
          onChanged={onChanged}
          showWbd
        />
      ) : null}
    </Stack>
  )
}
