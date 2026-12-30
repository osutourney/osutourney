import type { AuditWriter } from '@osutourney/audit';
import { roundScoringModeSchema, seedingMethodSchema } from '@osutourney/contracts/competition';
import { computeQualifierTopN, type GroupBypassLike } from '@osutourney/rules/qualifier-advancement';
import { DomainError } from '@osutourney/domain-kit';
import type { CompetitionStore } from '../domain/competition-store.js';
import {
  isQualifierRoundFinal,
  rankQualifierRound,
  readLobbyRuns,
  type QualifierMatchScore,
  type QualifierPlayer,
  type QualifierStanding,
} from '../domain/qualifier-round.js';
import { SEEDING_FORMULA_VERSION } from '../domain/seeding-methods.js';
import { isQualifierRound, sameJson } from './round-helpers.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** Result stored on `rounds.settings.qualifier`; the bracket and the dashboard read it. */
export type QualifierRoundResult = {
  final: boolean;
  /** Staff closed the round without waiting for the missing teams. */
  closed: boolean;
  topN: number | null;
  seedingMethod: string;
  /** Version of the formulas the round was first ranked with; older results have 1. */
  formulaVersion?: number;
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
  const stored = readQualifierResult(input.roundSettings);
  const formulaVersion = stored?.standings.length ? stored.formulaVersion ?? 1 : SEEDING_FORMULA_VERSION;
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
    formulaVersion,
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
    formulaVersion,
    standings,
    advanced_team_ids: final
      ? standings.flatMap((row) => row.advances && row.teamId != null ? [row.teamId] : [])
      : [],
  };
}

async function patchQualifier(store: CompetitionStore, roundId: number, qualifier: unknown) {
  // Merged by the store so a rule edit saved at the same time is not lost.
  await store.mergeRoundSettings(roundId, { qualifier });
}

/** Recomputes the seeds of every qualifier round of an edition. Only writes changes. */
export async function syncQualifierRounds(
  read: CompetitionStore,
  write: CompetitionStore,
  audit: AuditWriter,
  editionId: number,
): Promise<{ changed: number }> {
  const roundRows = (await read.listEditionRounds(editionId))
    .filter((round) => asObject(round.settings).enabled !== false && isQualifierRound(round));
  if (roundRows.length === 0) return { changed: 0 };

  const roundIds = roundRows.map((round) => round.id);
  const [edition, lobbyRows, scoreRows, playerRows, teamRows, divisionRows] = await Promise.all([
    read.findEdition(editionId),
    read.listLobbiesOfRounds(roundIds),
    read.listScoresOfRoundLobbies(roundIds),
    read.listOsuPlayers(editionId),
    read.listTeams(editionId),
    read.listDivisions(editionId),
  ]);
  const groupBypass = asObject(readEditionSettings(edition?.settings).structure).groupBypass as GroupBypassLike | undefined;

  let changed = 0;
  for (const round of roundRows) {
    const division = divisionRows.find((row) => row.id === round.division_id);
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
    await patchQualifier(write, round.id, result);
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
  read: CompetitionStore,
  write: CompetitionStore,
  audit: AuditWriter,
  roundId: number,
  input: { closed: boolean },
  actor?: string,
): Promise<{ edition_id: number }> {
  const row = await read.findRound(roundId);
  const editionId = row?.divisionEditionId ?? row?.phaseEditionId;
  if (!row || editionId == null) throw DomainError.notFound('Round not found');
  if (!isQualifierRound(row.round)) throw DomainError.invalid('errors.not_qualifiers_round');

  await patchQualifier(write, roundId, { ...asObject(asObject(row.round.settings).qualifier), closed: input.closed });
  await audit({
    actor_id: actor,
    action: input.closed ? 'round.qualifier-close' : 'round.qualifier-reopen',
    entityType: 'round',
    entityId: String(roundId),
    after: { closed: input.closed },
    metadata: { edition_id: editionId },
  });
  // Read back from the primary: a replica may not have the flag yet.
  await syncQualifierRounds(write, write, audit, editionId);
  return { edition_id: editionId };
}
