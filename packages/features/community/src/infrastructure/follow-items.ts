/** The matches and qualifier lobbies that concern a set of teams or matches, as followers see them. */
import { editions, lobbies, matches, players, teams, tournaments, type Database } from '@osutourney/database';
import { and, eq, inArray, isNotNull, notInArray, or, sql } from 'drizzle-orm';

export type FollowItem = {
  /** `match:<id>`, or `lobby:<id>` for a qualifier lobby. */
  key: string;
  scheduledAt: Date | null;
  endedAt: Date | null;
  finished: boolean;
  cancelled: boolean;
  teamIds: number[];
  matchup: string;
  editionId: number;
  tournamentId: number;
  tournamentSettings: unknown;
  editionName: string;
};

/** Editions the public cannot see, or that nobody waits on any more. */
const SILENT = ['draft', 'archived'];

export async function itemsFor(db: Database, teamIds: number[], matchIds: number[]): Promise<FollowItem[]> {
  if (!teamIds.length && !matchIds.length) return [];
  const [matchRows, lobbyRows] = await Promise.all([
    db.select({
      match: matches, lobbyAt: lobbies.scheduledAt, lobbyName: lobbies.name,
      tournamentId: tournaments.id, tournamentSettings: tournaments.settings,
      tournamentName: tournaments.name, editionName: editions.name,
    }).from(matches)
      .innerJoin(editions, eq(editions.id, matches.edition_id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .leftJoin(lobbies, eq(lobbies.id, matches.lobby_id))
      .where(and(notInArray(editions.status, SILENT), or(
        inArray(matches.home_team_id, teamIds), inArray(matches.away_team_id, teamIds), inArray(matches.id, matchIds),
      ))),
    teamIds.length ? db.select({
      lobby: lobbies, tournamentId: tournaments.id, tournamentSettings: tournaments.settings,
      tournamentName: tournaments.name, editionName: editions.name,
    }).from(lobbies)
      .innerJoin(editions, eq(editions.id, lobbies.edition_id))
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(and(
        notInArray(editions.status, SILENT),
        sql`jsonb_typeof(${lobbies.settings}->'team_ids') = 'array'`,
        sql`exists (select 1 from jsonb_array_elements_text(${lobbies.settings}->'team_ids') as t(id)
          where t.id in (${sql.join(teamIds.map((id) => sql`${String(id)}`), sql`, `)}))`,
      )) : [],
  ]);
  const names = await teamNames(db, matchRows.flatMap(({ match }) => [match.home_team_id, match.away_team_id]));
  const items: FollowItem[] = matchRows.map((row) => ({
    key: `match:${row.match.id}`,
    scheduledAt: row.match.scheduledAt ?? row.lobbyAt,
    endedAt: row.match.endedAt,
    finished: row.match.status === 'completed' || row.match.winner_team_id != null,
    cancelled: row.match.status === 'cancelled',
    teamIds: [row.match.home_team_id, row.match.away_team_id].filter((id): id is number => id != null),
    matchup: row.match.home_team_id != null && row.match.away_team_id != null
      ? `${names.get(row.match.home_team_id) ?? '?'} vs ${names.get(row.match.away_team_id) ?? '?'}`
      : row.lobbyName ?? `#${row.match.id}`,
    editionId: row.match.edition_id,
    tournamentId: row.tournamentId,
    tournamentSettings: row.tournamentSettings,
    editionName: `${row.tournamentName} · ${row.editionName}`,
  }));
  // A lobby with matches of its own is told through them.
  const lobbyIds = lobbyRows.map((row) => row.lobby.id);
  const played = lobbyIds.length
    ? await db.select({ id: matches.lobby_id }).from(matches).where(inArray(matches.lobby_id, lobbyIds))
    : [];
  const withMatches = new Set(played.map((row) => row.id));
  for (const row of lobbyRows) {
    if (withMatches.has(row.lobby.id)) continue;
    items.push({
      key: `lobby:${row.lobby.id}`,
      scheduledAt: row.lobby.scheduledAt,
      endedAt: row.lobby.endedAt,
      finished: row.lobby.endedAt != null,
      cancelled: row.lobby.status === 'cancelled',
      teamIds: ((row.lobby.settings as { team_ids?: unknown[] }).team_ids ?? []).map(Number),
      matchup: row.lobby.name,
      editionId: row.lobby.edition_id,
      tournamentId: row.tournamentId,
      tournamentSettings: row.tournamentSettings,
      editionName: `${row.tournamentName} · ${row.editionName}`,
    });
  }
  return items;
}

/** Teams each user plays in, across editions. */
export async function teamsOfUsers(db: Database, userIds: number[]) {
  const result = new Map<number, number[]>();
  if (!userIds.length) return result;
  const rows = await db.select({ user_id: players.user_id, team_id: players.team_id }).from(players)
    .where(and(inArray(players.user_id, userIds), isNotNull(players.team_id)));
  for (const row of rows) result.set(row.user_id!, [...(result.get(row.user_id!) ?? []), row.team_id!]);
  return result;
}

/** Which of these items are still there. */
export async function existingItems(db: Database, keys: string[]): Promise<Set<string>> {
  const ids = (prefix: string) => keys.filter((key) => key.startsWith(prefix)).map((key) => Number(key.slice(prefix.length)));
  const [matchIds, lobbyIds] = [ids('match:'), ids('lobby:')];
  const [foundMatches, foundLobbies] = await Promise.all([
    matchIds.length ? db.select({ id: matches.id }).from(matches).where(inArray(matches.id, matchIds)) : [],
    lobbyIds.length ? db.select({ id: lobbies.id }).from(lobbies).where(inArray(lobbies.id, lobbyIds)) : [],
  ]);
  return new Set([
    ...foundMatches.map((row) => `match:${row.id}`), ...foundLobbies.map((row) => `lobby:${row.id}`),
  ]);
}

async function teamNames(db: Database, ids: Array<number | null>) {
  const wanted = [...new Set(ids.filter((id): id is number => id != null))];
  if (!wanted.length) return new Map<number, string>();
  const rows = await db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, wanted));
  return new Map(rows.map((row) => [row.id, row.name]));
}
