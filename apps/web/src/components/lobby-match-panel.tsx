"use client"

import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { readMatchMeta } from "@osutourney/contracts"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { MatchMetaDialog } from "@/components/match-meta-dialog"
import { MatchReadinessBadges } from "@/components/match-readiness-badges"
import { getMatch, listRounds } from "@/features/competition/api"
import { matchTimersFor } from "@/features/competition/match-timers"
import { getEdition } from "@/features/dashboard/api"
import { lobbyStaffIds } from "@/features/competition/node-utils"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EditionDateTime } from "@/components/edition-datetime"

/** Readiness notices, stream/VOD links and event label of the match behind a lobby. */
export function LobbyMatchPanel({
  lobby,
  matchId,
  editionId,
}: {
  lobby: Record<string, unknown>
  matchId: string
  editionId: string
}) {
  const { t } = useSiteI18n()
  const qc = useQueryClient()
  const timezone = useEditionTimezone(editionId)
  const [editing, setEditing] = useState(false)
  const match = useQuery({
    queryKey: ["match", matchId],
    queryFn: () => getMatch(matchId),
    enabled: Boolean(matchId),
  })
  const edition = useQuery({ queryKey: ["dash-edition", editionId], queryFn: () => getEdition(editionId) })
  const rounds = useQuery({ queryKey: ["rounds", editionId], queryFn: () => listRounds(Number(editionId)) })
  if (!matchId) return null

  const row = match.data ?? null
  const meta = readMatchMeta(row?.result)
  const scheduledAt = lobby.scheduledAt ?? lobby.scheduled_at ?? row?.scheduledAt
  const casters = lobbyStaffIds(lobby, "caster").length
  const streamers = lobbyStaffIds(lobby, "streamer").length

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:matches.meta.panelTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          <MatchReadinessBadges
            input={{
              status: String(row?.status ?? lobby.status ?? ""),
              scheduledAt: typeof scheduledAt === "string" ? scheduledAt : null,
              homeTeamId: row?.home_team_id,
              awayTeamId: row?.away_team_id,
              refereeIds: lobbyStaffIds(lobby, "referee"),
              mpLink: String(lobby.externalId ?? lobby.external_id ?? "") || null,
              vodUrl: meta.vodUrl,
              hidden: meta.hidden,
              timers: matchTimersFor(edition.data?.settings, roundSettingsOf(rounds.data, row?.round_id)),
            }}
          />
          {typeof scheduledAt === "string" ? (
            <Text muted>
              <EditionDateTime value={scheduledAt} timezone={timezone} showZone />
            </Text>
          ) : null}
          <Text muted>
            {t("dashboard:matches.meta.staff", { streamers, casters })}
          </Text>
          <Text muted>
            {meta.eventLabel ? `${meta.eventLabel} · ` : ""}
            {meta.streamUrl ?? t("dashboard:matches.meta.noStream")}
            {meta.vodUrl ? ` · ${meta.vodUrl}` : ""}
          </Text>
          <Toolbar>
            <Button size="sm" variant="outline" disabled={!row} onClick={() => setEditing(true)}>
              {t("dashboard:matches.meta.edit")}
            </Button>
          </Toolbar>
        </Stack>
        <MatchMetaDialog
          match={row}
          open={editing}
          onOpenChange={setEditing}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["match", matchId] })
            void qc.invalidateQueries({ queryKey: ["matches", editionId] })
          }}
        />
      </Panel.Body>
    </Panel>
  )
}

function roundSettingsOf(rounds: unknown, roundId: unknown): unknown {
  if (!Array.isArray(rounds) || roundId == null) return undefined
  const found = (rounds as Record<string, unknown>[]).find((round) => String(round.id) === String(roundId))
  return found?.settings
}