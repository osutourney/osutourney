import type { Database } from '@osutourney/database';
import { rounds } from '@osutourney/database/competition';
import type { editions, phases } from '@osutourney/database/edition';
import type { users } from '@osutourney/database/identity';
import type { beatmaps, mappools } from '@osutourney/database/mappool';
import type { userAvailabilities } from '@osutourney/database/product';
import type { players, teams } from '@osutourney/database/roster';
import type { divisions, tournaments } from '@osutourney/database/tournament';
import { inArray, or } from 'drizzle-orm';

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];

/**
 * What competition reads from other modules; each owner answers for its tables. Every read takes
 * the handle, so it also works inside competition's transactions.
 */
export type CompetitionSources = {
  edition(db: Database, id: number): Promise<Row<typeof editions> | undefined>;
  activeEditions(db: Database): Promise<Array<Row<typeof editions>>>;
  editions(db: Database, ids: number[]): Promise<Array<Row<typeof editions>>>;
  guildId(db: Database, editionId: number): Promise<string | null>;
  tournament(db: Database, id: number): Promise<Row<typeof tournaments> | undefined>;
  phase(db: Database, id: number): Promise<Row<typeof phases> | undefined>;
  phases(db: Database, editionId: number): Promise<Array<Row<typeof phases>>>;
  division(db: Database, id: number): Promise<Row<typeof divisions> | undefined>;
  /** Ordered by id. */
  divisions(db: Database, editionId: number): Promise<Array<Row<typeof divisions>>>;
  teams(db: Database, editionId: number): Promise<Array<Row<typeof teams>>>;
  team(db: Database, id: number): Promise<Row<typeof teams> | undefined>;
  /** Ordered by id. */
  players(db: Database, editionId: number): Promise<Array<Row<typeof players>>>;
  users(db: Database, ids: number[]): Promise<Array<Row<typeof users>>>;
  availabilities(db: Database, editionId: number, userIds: number[]): Promise<Array<Row<typeof userAvailabilities>>>;
  editionPools(db: Database, editionId: number): Promise<Array<Row<typeof mappools>>>;
  roundPools(db: Database, roundIds: number[]): Promise<Array<Row<typeof mappools>>>;
  pools(db: Database, ids: number[]): Promise<Array<Row<typeof mappools>>>;
  beatmaps(db: Database, ids: number[]): Promise<Array<Row<typeof beatmaps>>>;
  /** Maps of these pools and the ones retired from them, in pool order. */
  poolBeatmaps(db: Database, poolIds: number[]): Promise<Array<Row<typeof beatmaps>>>;
};

/** Rounds of an edition: V1 through the division, legacy data through the phase. */
export async function editionRoundScope(db: Database, sources: CompetitionSources, editionId: number) {
  const [divisionRows, phaseRows] = await Promise.all([
    sources.divisions(db, editionId), sources.phases(db, editionId),
  ]);
  return {
    divisionRows,
    phaseRows,
    where: or(
      inArray(rounds.division_id, divisionRows.map((row) => row.id)),
      inArray(rounds.phase_id, phaseRows.map((row) => row.id)),
    ),
  };
}

/** Legacy phases first by their index; rounds without one go last. */
export function byPhaseThenIndex(phaseRows: Array<{ id: number; index: number }>) {
  const at = new Map(phaseRows.map((row) => [row.id, row.index]));
  const rank = (row: { phase_id: number | null }) => at.get(row.phase_id ?? 0) ?? Number.MAX_SAFE_INTEGER;
  return (a: { phase_id: number | null; index: number }, b: { phase_id: number | null; index: number }) =>
    rank(a) - rank(b) || a.index - b.index;
}

/** Players of an edition that have an osu! account. */
export async function osuPlayers(db: Database, sources: CompetitionSources, editionId: number) {
  const players = await sources.players(db, editionId);
  const users = new Map((await sources.users(db, players.map((row) => row.user_id))).map((row) => [row.id, row]));
  return players.flatMap((player) => {
    const osuId = users.get(player.user_id)?.osuId;
    return osuId ? [{ player_id: player.id, team_id: player.team_id, osu_id: osuId }] : [];
  });
}
