import { roundScoringModeSchema } from '@osutourney/contracts/competition';
import {
  buildSeedBreakdown, seedListWithoutScores,
  type SeedBreakdownTeam, type SeedMapInfo, type SeedPlayerInfo, type SeedTeamInfo,
} from '../domain/seed-breakdown.js';
import { readLobbyPlayerRuns, readLobbyRuns } from '../domain/qualifier-round.js';
import { readQualifierResult } from './qualifier-round.js';
import type { SeedBreakdownSource, SeedPoolMap } from '../domain/seed-breakdown-source.js';
import { isQualifierRound } from './round-helpers.js';

export type SeedBreakdownRound = {
  /** `null` when the edition has no qualifier results and the seeds are the ones staff set. */
  round_id: number | null;
  round_name: string | null;
  division_id: number | null;
  division_name: string | null;
  seeding_method: string | null;
  /** `false` while the seeds can still change. */
  final: boolean;
  maps: SeedMapInfo[];
  teams: SeedBreakdownTeam[];
};

export type EditionSeedBreakdown = { edition_id: number; rounds: SeedBreakdownRound[] };

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Played maps in pool order; one that left the pool keeps its id as its name. */
function describeMaps(keys: readonly string[], round: { id: number; settings: unknown }, pool: readonly SeedPoolMap[]): SeedMapInfo[] {
  const poolId = Number(asObject(round.settings).mappool_id);
  const own = pool.filter((map) => map.mappool_id === poolId || map.round_id === round.id);
  const found = keys.map((key) => {
    const matchesKey = (map: SeedPoolMap) => String(map.osuBeatmapId) === key || map.slot === key;
    const position = own.findIndex(matchesKey);
    const map = own[position] ?? pool.find((entry) => String(entry.osuBeatmapId) === key);
    return {
      position: position < 0 ? Infinity : position,
      info: {
        key,
        osu_beatmap_id: map?.osuBeatmapId ?? (/^\d+$/.test(key) ? Number(key) : null),
        slot: map?.slot ?? key,
        title: map?.title ?? null,
        artist: map?.artist ?? null,
        difficulty: map?.difficulty ?? null,
      },
    };
  });
  return found.sort((a, b) => (a.position === b.position ? 0 : a.position - b.position)).map((row) => row.info);
}

/** Seeds of an edition with everything needed to show them: team, map and player scores. */
export async function loadSeedBreakdown(source: SeedBreakdownSource, editionId: number, roundId?: number): Promise<EditionSeedBreakdown> {
  const { roundRows, teamRows, playerRows, poolRows } = await source.editionRows(editionId);

  const info = ({ team_id: _team, ...player }: typeof playerRows[number]): SeedPlayerInfo => player;
  const teamInfo: SeedTeamInfo[] = teamRows.map((team) => ({
    team_id: team.id,
    name: team.name,
    logo_url: team.logoUrl,
    countries: Array.isArray(team.countries) ? team.countries.map(String) : [],
    seed: team.seed,
    players: playerRows.filter((player) => player.team_id === team.id).map(info),
  }));

  const qualifiers = roundRows.filter(({ round }) => isQualifierRound(round)
    && (roundId == null || round.id === roundId)
    && (readQualifierResult(round.settings)?.standings.length ?? 0) > 0);
  if (qualifiers.length === 0) {
    return {
      edition_id: editionId,
      rounds: roundId != null ? [] : [{
        round_id: null, round_name: null, division_id: null, division_name: null,
        seeding_method: null, final: false, maps: [], teams: seedListWithoutScores(teamInfo),
      }],
    };
  }

  const { lobbyRows, scoreRows, playerScoreRows } = await source.resultRows(
    editionId, qualifiers.map(({ round }) => round.id),
  );
  const byOsuId = new Map(playerRows.flatMap((player) => player.osu_id
    ? [[player.osu_id, { player_id: player.player_id, team_id: player.team_id, osu_id: player.osu_id }] as const]
    : []));

  return {
    edition_id: editionId,
    rounds: qualifiers.map(({ round, division }) => {
      const result = readQualifierResult(round.settings)!;
      const own = lobbyRows.filter((lobby) => lobby.round_id === round.id);
      const teamRuns = own.flatMap((lobby) => readLobbyRuns(
        lobby.settings, byOsuId, scoreRows.filter((row) => row.lobby_id === lobby.id),
      ));
      const mode = roundScoringModeSchema.safeParse(asObject(round.settings).scoringMode);
      const maps = describeMaps([...new Set(teamRuns.map((run) => run.map))], round, poolRows);
      return {
        round_id: round.id,
        round_name: round.name,
        division_id: division?.id ?? null,
        division_name: division?.name ?? null,
        seeding_method: result.seedingMethod,
        final: result.final,
        maps,
        teams: buildSeedBreakdown({
          standings: result.standings,
          teamRuns,
          playerRuns: own.flatMap((lobby) => readLobbyPlayerRuns(
            lobby.settings, playerScoreRows.filter((row) => row.lobby_id === lobby.id),
          )),
          scoringMode: mode.success ? mode.data : undefined,
          maps,
          teams: teamInfo,
          freePlayers: playerRows.filter((player) => player.team_id == null).map(info),
        }),
      };
    }),
  };
}
