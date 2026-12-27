import type { AuditWriter } from '@osutourney/audit';
import {
  computeQualifierTopN,
  roundScoringModeSchema,
  seedingMethodSchema,
  type GroupBypassLike,
} from '@osutourney/contracts';
import {
  divisions,
  editions,
  lobbies,
  matches,
  matchScores,
  phases,
  players,
  rounds,
  teams,
  users,
  type Database,
} from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
  isQualifierRoundFinal,
  rankQualifierRound,
  readLobbyRuns,
  type QualifierMatchScore,
  type QualifierPlayer,
  type QualifierStanding,
} from '../domain/qualifier-round.js';
import { isQualifierRound, sameJson } from './round-helpers.js';
import { roundEditionScope } from './edition-scope.js';

/** Result stored on `rounds.settings.qualifier`; the bracket and the dashboard read it. */
export type QualifierRoundResult = {
  final: boolean;
  /** Staff closed the round without waiting for the missing teams. */
  closed: boolean;
  topN: number | null;
  seedingMethod: string;
  standings: QualifierStanding[];
  advanced_team_ids: number[];
};

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** `null` while the round has no computed result yet. */
export function readQualifierResult(roundSettings: unknown): QualifierRoundResult | null {
  const stored = asObject(asObject(roundSettings).qualifier);
  if (!Array.isArray(stored.standings)) return null;
  return stored as unknown as QualifierRoundResult;
}

/** Pure part of the sync: everything a round needs to seed its teams. */
export function buildQualifierResult(input: {
  roundSettings: unknown;
  lobbies: Array<{ status: string; settings: unknown; matchScores: QualifierMatchScore[] }>;
  players: QualifierPlayer[];
  teams: Array<{ id: number; seed: number | null }>;
  topN: number | null;
}): QualifierRoundResult {
  const settings = asObject(input.roundSettings);
  const method = seedingMethodSchema.safeParse(settings.seedingMethod);
  const mode = roundScoringModeSchema.safeParse(settings.scoringMode);
  const seedingMethod = method.success ? method.data : 'cumulative_score';
  const closed = asObject(settings.qualifier).closed === true;
  const byOsuId = new Map(input.players.map((player) => [player.osu_id, player]));
  const perLobby = input.lobbies.map((lobby) => ({
    status: lobby.status,
    runs: readLobbyRuns(lobby.settings, byOsuId, lobby.matchScores),
  }));
  const teamIds = new Set(input.teams.map((team) => team.id));
  const standings = rankQualifierRound({
    // Teams moved to another division or withdrawn must not take a seed.
    runs: perLobby.flatMap((lobby) => lobby.runs)
      .filter((run) => !run.entity.startsWith('team:') || teamIds.has(Number(run.entity.slice(5)))),
    seedingMethod,
    scoringMode: mode.success ? mode.data : undefined,
    topN: input.topN,
    seedByTeam: new Map(input.teams.flatMap((team) => team.seed == null ? [] : [[team.id, team.seed] as const])),
  });
  const final = isQualifierRoundFinal({
    closed,
    roundStatus: settings.status,
    lobbies: perLobby.map((lobby) => ({ status: lobby.status, hasRuns: lobby.runs.length > 0 })),
    teamIds: [...teamIds],
    standings,
  });
  return {
    final,
    closed,
    topN: input.topN,
    seedingMethod,
    standings,
    advanced_team_ids: final
      ? standings.flatMap((row) => row.advances && row.teamId != null ? [row.teamId] : [])
      : [],
  };
}

async function patchQualifier(db: Database, roundId: number, qualifier: unknown) {
  // Merge in SQL so a rule edit saved at the same time is not lost.
  await db.update(rounds).set({
    settings: sql`coalesce(${rounds.settings}, '{}'::jsonb) || ${JSON.stringify({ qualifier })}::jsonb`,
    updatedAt: new Date(),
  }).where(eq(rounds.id, roundId));
}

/** Recomputes the seeds of every qualifier round of an edition. Only writes changes. */
export async function syncQualifierRounds(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
): Promise<{ changed: number }> {
  const roundRows = (await dbRead.select({ round: rounds, division: divisions })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(roundEditionScope(editionId)))
    .filter(({ round }) => asObject(round.settings).enabled !== false && isQualifierRound(round));
  if (roundRows.length === 0) return { changed: 0 };

  const roundIds = roundRows.map(({ round }) => round.id);
  const [editionRows, lobbyRows, scoreRows, playerRows, teamRows, divisionRows] = await Promise.all([
    dbRead.select({ settings: editions.settings }).from(editions).where(eq(editions.id, editionId)).limit(1),
    dbRead.select({ id: lobbies.id, round_id: lobbies.round_id, status: lobbies.status, settings: lobbies.settings })
      .from(lobbies).where(inArray(lobbies.round_id, roundIds)),
    dbRead.select({
      lobby_id: matches.lobby_id,
      index: matchScores.index,
      team_id: matchScores.team_id,
      score: matchScores.score,
      details: matchScores.details,
    }).from(matchScores)
      .innerJoin(matches, eq(matches.id, matchScores.match_id))
      .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id))
      .where(inArray(lobbies.round_id, roundIds)),
    dbRead.select({ player_id: players.id, team_id: players.team_id, osu_id: users.osuId })
      .from(players).innerJoin(users, eq(players.user_id, users.id))
      .where(and(eq(players.edition_id, editionId), isNotNull(users.osuId))),
    dbRead.select({ id: teams.id, seed: teams.seed, division_id: teams.division_id })
      .from(teams).where(eq(teams.edition_id, editionId)),
    dbRead.select({ id: divisions.id }).from(divisions).where(eq(divisions.edition_id, editionId)),
  ]);
  const groupBypass = asObject(asObject(editionRows[0]?.settings).structure).groupBypass as GroupBypassLike | undefined;

  let changed = 0;
  for (const { round, division } of roundRows) {
    const divisionSettings = asObject(division?.settings);
    const breakdown = computeQualifierTopN({
      enabledCodes: Array.isArray(divisionSettings.enabledRoundCodes)
        ? divisionSettings.enabledRoundCodes.map(String)
        : [],
      groupTeams: typeof divisionSettings.groupTeams === 'number' ? divisionSettings.groupTeams : null,
      capacity: division?.capacity,
      groupBypass,
    });
    const result = buildQualifierResult({
      roundSettings: round.settings,
      lobbies: lobbyRows.filter((lobby) => lobby.round_id === round.id).map((lobby) => ({
        status: lobby.status,
        settings: lobby.settings,
        matchScores: scoreRows.filter((row) => row.lobby_id === lobby.id),
      })),
      players: playerRows.flatMap((player) => player.osu_id ? [{ ...player, osu_id: player.osu_id }] : []),
      // Before assignment finishes a lone division owns every team that has no division yet.
      teams: teamRows.filter((team) => round.division_id == null
        || team.division_id === round.division_id
        || (team.division_id == null && divisionRows.length <= 1)),
      topN: breakdown?.topN ?? null,
    });
    const stored = readQualifierResult(round.settings);
    if (!stored && result.standings.length === 0) continue;
    if (sameJson(stored, JSON.parse(JSON.stringify(result)))) continue;
    await patchQualifier(dbWrite, round.id, result);
    changed += 1;
    if (result.final !== (stored?.final ?? false)) {
      await audit({
        action: result.final ? 'round.qualifier-final' : 'round.qualifier-reopened',
        entityType: 'round',
        entityId: String(round.id),
        after: { topN: result.topN, advanced_team_ids: result.advanced_team_ids, seedingMethod: result.seedingMethod },
        metadata: { edition_id: editionId },
      });
    }
  }
  return { changed };
}

/**
 * Staff closes a qualifier round with the teams that played (or reopens it). The seeds
 * are recomputed right away; callers refresh the competition to seed the bracket.
 */
export async function finalizeQualifierRound(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  roundId: number,
  input: { closed: boolean },
  actor?: string,
): Promise<{ edition_id: number }> {
  const [row] = await dbRead.select({ round: rounds, division_edition: divisions.edition_id, phase_edition: phases.edition_id })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(eq(rounds.id, roundId)).limit(1);
  const editionId = row?.division_edition ?? row?.phase_edition;
  if (!row || editionId == null) throw DomainError.notFound('Round not found');
  if (!isQualifierRound(row.round)) throw DomainError.invalid('errors.not_qualifiers_round');

  await patchQualifier(dbWrite, roundId, { ...asObject(asObject(row.round.settings).qualifier), closed: input.closed });
  await audit({
    actor_id: actor,
    action: input.closed ? 'round.qualifier-close' : 'round.qualifier-reopen',
    entityType: 'round',
    entityId: String(roundId),
    after: { closed: input.closed },
    metadata: { edition_id: editionId },
  });
  // Read back from the primary: a replica may not have the flag yet.
  await syncQualifierRounds(dbWrite, dbWrite, audit, editionId);
  return { edition_id: editionId };
}
