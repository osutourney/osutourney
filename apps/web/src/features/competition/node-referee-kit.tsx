"use client"

import { rowsOf } from "@/lib/paged-list"
import type { MatchView } from '@osutourney/contracts/competition-views';
import { resolveBroadcastTemplates } from '@osutourney/contracts/broadcast-templates';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import {
  announcementText,
  mpLinkFor,
  resultsCopypasta,
  startingSoonText,
  streamTitle,
  type ResultsLabels,
} from '@osutourney/rules/referee-helpers';
import { Button, Input, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { CopyBlock } from "@/components/copy-block"
import { FormField } from "@/components/form-field"
import { cleanLinks, LinkListField } from "@/components/link-list-field"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  forfeitBracketNode,
  forfeitLobby,
  getLobbyDraft,
  getMatch,
  patchMatchMeta,
} from "@/features/competition/api"
import { readNodeDraft, type DraftEntry } from "@/features/competition/node-utils"
import { getEdition, getTournament, listTeams } from "@/lib/dashboard-api"
import { useEditionTimezone } from "@/hooks/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { EditionDateTime } from "@/components/edition-datetime"
import { formatInTimezone } from "@/lib/tournament-timezone"
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { draftScoreWinner } from "@/features/competition/draft-ui-helpers"

type TeamSide = "home" | "away"

/** `Tournament | Edition` when both differ; otherwise whichever is present. */
function broadcastTournamentLabel(tournamentName: string, editionName: string): string {
  const tournament = tournamentName.trim()
  const edition = editionName.trim()
  if (tournament && edition && tournament.toLowerCase() !== edition.toLowerCase()) {
    return `${tournament} | ${edition}`
  }
  return tournament || edition
}

/**
 * Spodai-sheet one-clicks next to the rundown: stream title / announcement,
 * Discord results copypasta, stream+VOD fields, and WBD.
 */
function editionMatchIndex(
  preferred: number | null | undefined,
  matchRow: Record<string, unknown>,
  lobbyRow: Record<string, unknown> | null,
): number | undefined {
  const settings = readLobbySettings(lobbyRow?.settings)
  const result = asRecord(matchRow.result) ?? {}
  const candidates = [
    preferred,
    matchRow.match_index,
    matchRow.matchIndex,
    result.match_index,
    result.matchIndex,
    settings.match_index,
    settings.matchIndex,
  ]
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

export function NodeRefereeKit({
  editionId,
  lobby,
  matchId,
  homeId,
  awayId,
  teamLabel,
  nodeId,
  matchIndex,
  finished = false,
  onChanged,
}: {
  editionId: string
  lobby: Record<string, unknown> | null
  matchId: string
  homeId: string
  awayId: string
  teamLabel: (id: string) => string
  /** When set, WBD uses the bracket-node forfeit (advances the bracket). */
  nodeId?: string
  /** Bracket node index for Discord results (`Match N`). */
  matchIndex?: number | null
  finished?: boolean
  onChanged?: () => void
}) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const timezone = useEditionTimezone(editionId)
  const lobbyId = lobby ? String(lobby.id ?? "") : ""

  const match = useQuery({
    queryKey: ["match", matchId],
    queryFn: () => getMatch(matchId),
    enabled: Boolean(matchId),
  })
  const teams = useQuery({
    queryKey: ["teams", editionId],
    queryFn: () => listTeams({ edition_id: editionId }),
  })
  const draftQuery = useQuery({
    queryKey: ["lobby-draft", lobbyId],
    queryFn: () => getLobbyDraft(lobbyId),
    enabled: Boolean(lobbyId),
  })

  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId),
  })
  const tournamentId = String(edition.data?.tournament_id ?? "")
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })
  const teamName = useMemo(
    () => new Map(rowsOf(teams.data).map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )
  const teamSeed = useMemo(() => {
    const map = new Map<string, number>()
    for (const team of rowsOf(teams.data)) {
      const seed = Number(team.seed)
      if (Number.isFinite(seed) && seed > 0) map.set(String(team.id), Math.floor(seed))
    }
    return map
  }, [teams.data])
  const row: Partial<MatchView> = match.data ?? {}
  const red =
    (homeId && teamLabel(homeId)) ||
    teamName.get(String(row.home_team_id ?? "")) ||
    t("dashboard:competitionFlow.sideRed")
  const blue =
    (awayId && teamLabel(awayId)) ||
    teamName.get(String(row.away_team_id ?? "")) ||
    t("dashboard:competitionFlow.sideBlue")
  const homeSeed = homeId ? teamSeed.get(homeId) ?? null : null
  const awaySeed = awayId ? teamSeed.get(awayId) ?? null : null
  const draft = readNodeDraft(draftQuery.data)
  const meta = readMatchMeta(row.result)
  const settings = readLobbySettings(lobby?.settings)
  const editionSettings = readStoredEditionSettings(edition.data?.settings)
  const editionMatchRules =
    asRecord(editionSettings.match_rules ?? editionSettings.matchRules) ?? {}
  const broadcastTemplates = resolveBroadcastTemplates(editionMatchRules, settings, meta)
  const scheduledAt = lobby?.scheduledAt ?? lobby?.scheduled_at
  const when =
    typeof scheduledAt === "string"
      ? `${formatInTimezone(scheduledAt, timezone, undefined, lng)} ${timezone}`
      : undefined
  const whenLabel =
    typeof scheduledAt === "string" ? (
      <EditionDateTime value={String(scheduledAt)} timezone={timezone} showZone />
    ) : null
  const mpId = String(lobby?.externalId ?? lobby?.external_id ?? "")
  const side = (entry: DraftEntry) => (entry.side === "red" ? red : blue)
  const slotOf = (entry: DraftEntry) => entry.slot ?? String(entry.beatmap_id ?? "?")

  const labels: ResultsLabels = {
    protects: t("dashboard:referee.results.protects"),
    bans: t("dashboard:referee.results.bans"),
    rundown: t("dashboard:referee.results.rundown"),
    winner: t("dashboard:referee.results.winner"),
    mpLink: t("dashboard:referee.results.mpLink"),
    informative: t("dashboard:referee.results.informative"),
    pickedBy: t("dashboard:referee.results.pickedBy"),
  }
  const score = draft?.score ?? { red: 0, blue: 0 }
  const matchNumber = editionMatchIndex(matchIndex, asRecord(row) ?? {}, lobby)
  const results = resultsCopypasta(
    {
      home: red,
      away: blue,
      homeSeed,
      awaySeed,
      homeScore: score.red,
      awayScore: score.blue,
      winner: draftScoreWinner(score, red, blue),
      protects: draft?.protects.map((entry) => ({ team: side(entry), map: slotOf(entry) })),
      bans: draft?.bans.map((entry) => ({ team: side(entry), map: slotOf(entry) })),
      maps: draft?.picks.map((entry) => ({ slot: slotOf(entry), pickedBy: side(entry) })),
      mpLink: mpId ? mpLinkFor(mpId) : undefined,
      eventLabel: meta.eventLabel ?? undefined,
      matchId: matchNumber,
    },
    labels,
  )
  const tournamentRow = asRecord(tournament.data) ?? {}
  const editionRow = asRecord(edition.data) ?? {}
  const tournamentName = String(
    settings.tournament_name ?? tournamentRow.name ?? tournamentRow.title ?? "",
  )
  const editionName = String(editionRow.name ?? "")
  const streamInput = {
    tournament: broadcastTournamentLabel(tournamentName, editionName) || String(lobby?.name ?? ""),
    home: red,
    away: blue,
    homeSeed,
    awaySeed,
    eventLabel: meta.eventLabel ?? undefined,
    streamUrl: meta.streamUrl ?? undefined,
    when,
    templates: broadcastTemplates,
  }

  const savedLinks = JSON.stringify([meta.streamUrls ?? [], meta.vodUrls ?? []])
  const [streamUrls, setStreamUrls] = useState(meta.streamUrls ?? [])
  const [vodUrls, setVodUrls] = useState(meta.vodUrls ?? [])
  const [eventLabel, setEventLabel] = useState(meta.eventLabel ?? "")
  useEffect(() => {
    const [streams, vods] = JSON.parse(savedLinks) as [string[], string[]]
    setStreamUrls(streams)
    setVodUrls(vods)
    setEventLabel(meta.eventLabel ?? "")
  }, [savedLinks, meta.eventLabel, matchId])

  const saveMeta = useMutation({
    mutationFn: () =>
      patchMatchMeta(matchId, { streamUrls: cleanLinks(streamUrls), vodUrls: cleanLinks(vodUrls), eventLabel }),
    onSuccess: () => {
      notify.success(t("dashboard:matches.meta.saved"))
      void qc.invalidateQueries({ queryKey: ["match", matchId] })
      onChanged?.()
    },
    onError: (error) => notify.error(error),
  })

  async function wbd(winner: TeamSide) {
    const winnerName = winner === "home" ? red : blue
    const loserName = winner === "home" ? blue : red
    const loserSide: TeamSide = winner === "home" ? "away" : "home"
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.node.wbdConfirmTitle", { team: winnerName }),
      description: t("dashboard:competitionFlow.node.wbdConfirm", {
        winner: winnerName,
        loser: loserName,
      }),
      confirmLabel: t("dashboard:competitionFlow.node.wbd", { team: winnerName }),
      destructive: true,
    })
    if (!ok) return
    try {
      if (nodeId) await forfeitBracketNode(nodeId, loserSide)
      else if (lobbyId) await forfeitLobby(lobbyId, { side: loserSide })
      else throw new Error("No lobby or node for WBD")
      notify.success(t("dashboard:competitionFlow.node.wbdDone", { team: winnerName }))
      onChanged?.()
    } catch (error) {
      notify.error(error)
    }
  }

  const hasTeams = Boolean(homeId && awayId)
  const canWbd = hasTeams && !finished && Boolean(nodeId || lobbyId)

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.kitTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          {whenLabel ? <Text muted>{whenLabel}</Text> : null}
          <CopyBlock title={t("dashboard:referee.streamTitle")} text={streamTitle(streamInput)} />
          <CopyBlock title={t("dashboard:referee.announcement")} text={announcementText(streamInput)} />
          <CopyBlock title={t("dashboard:referee.startingSoon")} text={startingSoonText(streamInput)} />
          <CopyBlock
            title={t("dashboard:referee.resultsTitle")}
            hint={t("dashboard:referee.resultsHint")}
            text={results}
          />

          {matchId ? (
            <Stack spacing="tight">
              <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.linksTitle")}</Text>
              <LinkListField
                label={t("dashboard:matches.meta.streamUrl")}
                placeholder="https://twitch.tv/…"
                currentLabel={t("dashboard:matches.meta.currentStream")}
                value={streamUrls}
                onChange={setStreamUrls}
              />
              <LinkListField
                label={t("dashboard:matches.meta.vodUrl")}
                placeholder="https://youtube.com/…"
                value={vodUrls}
                onChange={setVodUrls}
              />
              <FormField label={t("dashboard:matches.meta.eventLabel")}>
                <Input
                  value={eventLabel}
                  maxLength={64}
                  onChange={(e) => setEventLabel(e.target.value)}
                  placeholder={t("dashboard:matches.meta.eventPlaceholder")}
                />
              </FormField>
              <Toolbar>
                <Button size="sm" loading={saveMeta.isPending} onClick={() => saveMeta.mutate()}>
                  {t("dashboard:matches.meta.save")}
                </Button>
              </Toolbar>
            </Stack>
          ) : (
            <Text muted>{t("dashboard:referee.noMatchYet")}</Text>
          )}

          <Stack spacing="tight">
            <Text style={{ fontWeight: 600 }}>{t("dashboard:competitionFlow.node.wbdTitle")}</Text>
            <Text muted>{t("dashboard:competitionFlow.node.wbdHint")}</Text>
            <Toolbar>
              <Button
                size="sm"
                variant="outline"
                disabled={!canWbd}
                onClick={() => void wbd("home")}
              >
                {t("dashboard:competitionFlow.node.wbd", { team: red })}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canWbd}
                onClick={() => void wbd("away")}
              >
                {t("dashboard:competitionFlow.node.wbd", { team: blue })}
              </Button>
            </Toolbar>
          </Stack>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
