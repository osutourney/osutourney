'use client';

import type { MatchView } from '@osutourney/contracts/competition-views';
import { rowsOf } from "@/lib/paged-list"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { toEntityId } from "@/lib/public-id"
import type { QueryClient } from '@tanstack/react-query';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { mapWinnersFromScores } from '@osutourney/rules/referee-helpers';
import { refereeRulesFacts } from '@osutourney/rules/referee-rules-facts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { skipDraftForFormat } from '@/features/competition/draft-ui-helpers';
import { labelOf } from '@/components/resource-list';
import { closeLobby, getLobbyDraft, getMatch, listMatchScores, listRounds } from '@/features/competition/api';
import { activeDraftStep, readNodeDraft } from '@/features/competition/node-utils';
import { getEdition, getTournament, listPlayers, listStaff, listTeams } from '@/lib/dashboard-api';
import { readEditionSettings, resolveSlotColors } from '@/lib/edition-config';
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"

/** The match on the sheet: its data, teams, draft state and rules. */
export function useSheetMatch({ lobby, lobbyId, matchId, editionId, roundProp, homeIdProp, awayIdProp, teamLabelProp, onChanged, t, notify, qc, editionIdNum }: {
  lobby: Record<string, unknown>;
  lobbyId: string;
  matchId: string;
  editionId: string;
  roundProp: Record<string, unknown> | null;
  homeIdProp: string | undefined;
  awayIdProp: string | undefined;
  teamLabelProp: ((id: string) => string) | undefined;
  onChanged: (() => void) | undefined;
  t: ReturnType<typeof useSiteI18n>['t'];
  notify: ReturnType<typeof useNotify>;
  qc: QueryClient;
  editionIdNum: ReturnType<typeof toEntityId>;
}) {
  const match = useQuery({
    queryKey: ["match", matchId],
    queryFn: () => getMatch(matchId),
    enabled: Boolean(matchId),
  })
  const teams = useQuery({
    queryKey: ["teams", editionId],
    queryFn: () => listTeams({ edition_id: editionId }),
  })
  const players = useQuery({
    queryKey: ["players", editionId],
    queryFn: () => listPlayers({ edition_id: editionId }),
  })
  const staff = useQuery({
    queryKey: ["staff", editionId],
    queryFn: () => listStaff({ edition_id: editionId }),
  })
  const rounds = useQuery({
    queryKey: ["rounds", editionId],
    queryFn: () => listRounds(editionIdNum),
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
  const homeId = homeIdProp ?? String(row.home_team_id ?? "")
  const awayId = awayIdProp ?? String(row.away_team_id ?? "")
  const teamLabel =
    teamLabelProp ?? ((id: string) => teamName.get(id) ?? id)
  const home = homeId ? teamLabel(homeId) : t("dashboard:competitionFlow.sideRed")
  const away = awayId ? teamLabel(awayId) : t("dashboard:competitionFlow.sideBlue")
  const homeSeed = homeId ? teamSeed.get(homeId) ?? null : null
  const awaySeed = awayId ? teamSeed.get(awayId) ?? null : null
  const logoOf = (id: string) => {
    const team = rowsOf(teams.data).find((item) => String(item.id) === id)
    return team?.logoUrl as string | null | undefined
  }
  const homeLogo = logoOf(homeId)
  const awayLogo = logoOf(awayId)
  const draft = readNodeDraft(draftQuery.data)
  const step = activeDraftStep(draft)
  const meta = readMatchMeta(row.result)
  const settings = useMemo(() => readLobbySettings(lobby.settings), [lobby.settings])
  const roundId = String(row.round_id ?? lobby.round_id ?? "")
  const round =
    roundProp ??
    rowsOf(rounds.data).find((r) => String(r.id) === roundId) ??
    null
  const facts = useMemo(
    () =>
      refereeRulesFacts({
        draft,
        lobbySettings: settings,
        roundSettings: round?.settings,
        editionSettings: edition.data?.settings,
      }),
    [draft, settings, round?.settings, edition.data?.settings],
  )
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )
  const skipDraft = skipDraftForFormat(facts.format)
  const playersPerSide = facts.playersPerSide ?? Number(settings.players_per_side ?? 1)
  const mapScoresQuery = useQuery({
    queryKey: ["match-scores", matchId],
    queryFn: () => listMatchScores(matchId),
    enabled: Boolean(matchId),
  })
  const mapWinners = useMemo(
    () => mapWinnersFromScores(rowsOf(mapScoresQuery.data), homeId, awayId),
    [mapScoresQuery.data, homeId, awayId],
  )
  const closeAdvance = useMutation({
    mutationFn: () => closeLobby(lobbyId, true),
    onSuccess: (outcome) => {
      if (outcome.waitingForWinner) notify.error(t("dashboard:lobby.closedWithoutWinner"))
      else notify.success(t("dashboard:lobby.closedAndAdvanced"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["lobby-match", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["matches", editionId] })
      void qc.invalidateQueries({ queryKey: ["match-corrections", matchId] })
      onChanged?.()
    },
    onError: (e) => notify.error(e),
  })

  return { match, teams, players, staff, edition, tournament, teamName, row, homeId, awayId, teamLabel, home, away, homeSeed, awaySeed, homeLogo, awayLogo, draft, step, meta, settings, round, facts, slotColors, skipDraft, playersPerSide, mapScoresQuery, mapWinners, closeAdvance };
}
