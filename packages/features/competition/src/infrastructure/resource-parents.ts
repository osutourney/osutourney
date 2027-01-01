import { matchPhase } from '@osutourney/rules/match-phase';
import type { Database } from '@osutourney/database';
import { bracketNodes, brackets, lobbies, lobbyTeams, matchScores, matches, refereeReleases, rounds, teamScores, lobbyStaff } from '@osutourney/database/competition';
import { and, asc, count, eq, gt, inArray, isNull, or } from 'drizzle-orm';

/** What a competition resource hangs from, or undefined when the id is not one. */
export async function competitionResourceParent(
  db: Database,
  kind: 'lobby' | 'match' | 'round' | 'bracket' | 'node' | 'matchScore' | 'release',
  id: number,
) {
  switch (kind) {
    case 'lobby': {
      const [row] = await db.select({ editionId: lobbies.edition_id }).from(lobbies).where(eq(lobbies.id, id)).limit(1);
      return row;
    }
    case 'match': {
      const [row] = await db.select({ editionId: matches.edition_id }).from(matches).where(eq(matches.id, id)).limit(1);
      return row;
    }
    case 'round': {
      const [row] = await db.select({ divisionId: rounds.division_id, phaseId: rounds.phase_id })
        .from(rounds).where(eq(rounds.id, id)).limit(1);
      return row;
    }
    case 'bracket': {
      const [row] = await db.select({ divisionId: brackets.division_id, phaseId: brackets.phase_id })
        .from(brackets).where(eq(brackets.id, id)).limit(1);
      return row;
    }
    case 'node': {
      const [row] = await db.select({ divisionId: brackets.division_id, phaseId: brackets.phase_id })
        .from(bracketNodes).innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
        .where(eq(bracketNodes.id, id)).limit(1);
      return row;
    }
    case 'matchScore': {
      const [row] = await db.select({ editionId: matches.edition_id })
        .from(matchScores).innerJoin(matches, eq(matchScores.match_id, matches.id))
        .where(eq(matchScores.id, id)).limit(1);
      return row;
    }
    case 'release': {
      const [row] = await db.select({ editionId: matches.edition_id })
        .from(refereeReleases).innerJoin(matches, eq(refereeReleases.match_id, matches.id))
        .where(eq(refereeReleases.id, id)).limit(1);
      return row;
    }
  }
}

/** Whether matches or scores name the team. */
export async function teamHasHistory(db: Database, teamId: number): Promise<boolean> {
  const [played] = await db.select({ id: matches.id }).from(matches)
    .where(or(eq(matches.home_team_id, teamId), eq(matches.away_team_id, teamId), eq(matches.winner_team_id, teamId)))
    .limit(1);
  if (played) return true;
  const [scored] = await db.select({ id: teamScores.match_id }).from(teamScores)
    .where(eq(teamScores.team_id, teamId)).limit(1);
  return scored !== undefined;
}

/** Matches of those teams or ids, and the qualifier lobbies of those teams. */
export async function listFixtures(db: Database, teamIds: number[], matchIds: number[]) {
  const [matchRows, lobbyRows] = await Promise.all([
    db.select({ match: matches, lobbyScheduledAt: lobbies.scheduledAt, lobbyName: lobbies.name }).from(matches)
      .leftJoin(lobbies, eq(lobbies.id, matches.lobby_id))
      .where(or(
        inArray(matches.home_team_id, teamIds), inArray(matches.away_team_id, teamIds), inArray(matches.id, matchIds),
      )),
    teamIds.length ? db.select().from(lobbies).where(inArray(
      lobbies.id, db.select({ id: lobbyTeams.lobby_id }).from(lobbyTeams).where(inArray(lobbyTeams.team_id, teamIds)),
    )) : [],
  ]);
  const lobbyIds = lobbyRows.map((row) => row.id);
  const played = lobbyIds.length
    ? await db.select({ id: matches.lobby_id }).from(matches).where(inArray(matches.lobby_id, lobbyIds))
    : [];
  return {
    matches: matchRows.map(({ match, lobbyScheduledAt, lobbyName }) => ({ ...match, lobbyScheduledAt, lobbyName })),
    lobbies: lobbyRows,
    playedLobbyIds: played.flatMap((row) => (row.id == null ? [] : [row.id])),
  };
}

export async function findExistingFixtures(db: Database, matchIds: number[], lobbyIds: number[]) {
  const [foundMatches, foundLobbies] = await Promise.all([
    matchIds.length ? db.select({ id: matches.id }).from(matches).where(inArray(matches.id, matchIds)) : [],
    lobbyIds.length ? db.select({ id: lobbies.id }).from(lobbies).where(inArray(lobbies.id, lobbyIds)) : [],
  ]);
  return { matchIds: foundMatches.map((row) => row.id), lobbyIds: foundLobbies.map((row) => row.id) };
}

export async function listEditionMatchIds(db: Database, editionId: number): Promise<number[]> {
  const rows = await db.select({ id: matches.id }).from(matches).where(eq(matches.edition_id, editionId));
  return rows.map((row) => row.id);
}

export async function countMatchesByEdition(db: Database, editionIds: number[]): Promise<Map<number, number>> {
  if (!editionIds.length) return new Map();
  const rows = await db.select({ editionId: matches.edition_id, total: count() }).from(matches)
    .where(inArray(matches.edition_id, editionIds)).groupBy(matches.edition_id);
  return new Map(rows.map((row) => [row.editionId, Number(row.total)]));
}

/** How far along each edition is: matches played and running, and the next one with a time. */
export async function matchActivityByEdition(db: Database, editionIds: number[], now = new Date()) {
  const activity = new Map<number, { finished: number; live: number; nextAt: Date | null }>();
  if (!editionIds.length) return activity;
  const rows = await db.select({ editionId: matches.edition_id, status: matches.status, at: matches.scheduledAt })
    .from(matches).where(inArray(matches.edition_id, editionIds));
  for (const row of rows) {
    const entry = activity.get(row.editionId) ?? { finished: 0, live: 0, nextAt: null };
    const phase = matchPhase({ status: row.status, scheduledAt: row.at, hasTeams: true, now });
    if (phase === 'finished') entry.finished += 1;
    else if (phase === 'live') entry.live += 1;
    else if (row.at && row.at >= now && phase !== 'cancelled' && (!entry.nextAt || row.at < entry.nextAt)) entry.nextAt = row.at;
    activity.set(row.editionId, entry);
  }
  return activity;
}

/** Rounds hanging from these divisions or legacy phases, in round order. */
export function listRoundsUnder(db: Database, divisionIds: number[], phaseIds: number[]) {
  if (!divisionIds.length && !phaseIds.length) return Promise.resolve([]);
  return db.select().from(rounds)
    .where(or(inArray(rounds.division_id, divisionIds), inArray(rounds.phase_id, phaseIds)))
    .orderBy(asc(rounds.index));
}

export async function listDivisionBracketData(db: Database, divisionId: number) {
  const bracketRows = await db.select().from(brackets).where(eq(brackets.division_id, divisionId));
  const bracketIds = bracketRows.map((bracket) => bracket.id);
  const nodes = bracketIds.length
    ? await db.select().from(bracketNodes).where(inArray(bracketNodes.bracket_id, bracketIds))
    : [];
  const nodeIds = nodes.map((node) => node.id);
  const matchRows = nodeIds.length
    ? await db.select().from(matches).where(inArray(matches.bracket_node_id, nodeIds))
    : [];
  return { brackets: bracketRows, nodes, matches: matchRows };
}

/** Lobbies of those editions still to be played (or barely started), with who covers each. */
export async function listStaffableLobbies(db: Database, editionIds: number[], since: Date) {
  if (!editionIds.length) return [];
  const rows = await db.select().from(lobbies).where(and(
    inArray(lobbies.edition_id, editionIds),
    eq(lobbies.status, 'scheduled'),
    or(isNull(lobbies.scheduledAt), gt(lobbies.scheduledAt, since)),
  ));
  if (!rows.length) return [];
  const staff = await db.select().from(lobbyStaff).where(inArray(lobbyStaff.lobby_id, rows.map((row) => row.id)));
  const byLobby = new Map<number, Array<{ userId: number; role: string }>>();
  for (const row of staff) byLobby.set(row.lobby_id, [...(byLobby.get(row.lobby_id) ?? []), { userId: row.user_id, role: row.role }]);
  return rows.map((row) => ({
    id: row.id, editionId: row.edition_id, name: row.name, scheduledAt: row.scheduledAt, staff: byLobby.get(row.id) ?? [],
  }));
}
