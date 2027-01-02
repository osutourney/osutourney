import { readMatchMeta } from '@osutourney/contracts/match-meta';
import type { Database } from '@osutourney/database';
import { bracketNodes, brackets, matches, matchScores, playerScores } from '@osutourney/database/competition';
import { lobbyStaffIds, readNodeDraft } from '@osutourney/rules/node-draft';
import { and, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import type { AnnouncementData } from '../domain/match-announcement.js';
import { listMatchGameScores, readLobby, readRound } from './competition-reads.js';
import type { CompetitionSources } from './sources.js';

const STAFF_ROLES = ['referee', 'streamer', 'caster'] as const;

export async function readAnnouncementData(
  db: Database, matchId: number, sources: CompetitionSources,
): Promise<AnnouncementData | null> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match || readMatchMeta(match.result).hidden) return null;
  const edition = await sources.edition(db, match.edition_id);
  const tournament = edition && await sources.tournament(db, edition.tournament_id);
  if (!edition || !tournament) return null;

  const lobby = match.lobby_id ? await readLobby(db, match.lobby_id) : undefined;
  const round = match.round_id ? await readRound(db, match.round_id) : undefined;
  const [node] = match.bracket_node_id
    ? await db.select().from(bracketNodes).where(eq(bracketNodes.id, match.bracket_node_id)).limit(1)
    : [];
  const team = async (id: number | null) => (id ? (await sources.team(db, id))?.name ?? null : null);
  const poolId = Number(readNodeDraft(match.result)?.mappool_id);
  const assigned = STAFF_ROLES.flatMap((role) => (lobby ? lobbyStaffIds(lobby, role) : [])
    .map(Number).filter((id) => id > 0).map((userId) => ({ role, userId })));
  const users = assigned.length ? await sources.users(db, assigned.map((item) => item.userId)) : [];
  const teamIds = [match.home_team_id, match.away_team_id];
  const roster = await sources.players(db, edition.id);
  const playerIds = roster
    .filter((row) => row.team_id != null && teamIds.includes(row.team_id)).map((row) => row.user_id);
  const players = playerIds.length ? await sources.users(db, playerIds) : [];

  const [best] = await db.select({
    score: playerScores.score, player_id: playerScores.player_id, beatmap_id: matchScores.beatmap_id,
  }).from(playerScores).innerJoin(matchScores, eq(playerScores.match_score_id, matchScores.id))
    .where(eq(matchScores.match_id, matchId)).orderBy(desc(playerScores.score)).limit(1);
  const games = await listMatchGameScores(db, matchId, sources);
  const bestUser = roster.find((row) => row.id === best?.player_id)?.user_id;
  const [bestName] = bestUser ? await sources.users(db, [bestUser]) : [];

  return {
    topScore: best && bestName ? {
      player: bestName.username, score: best.score,
      slot: games.find((game) => game.beatmap_id === best.beatmap_id)?.slot ?? null,
    } : null,
    bracket: node ? await bracketOutcome(db, node) : null,
    match,
    lobby: lobby ?? null,
    edition,
    tournament,
    guildId: await sources.guildId(db, edition.id),
    roundName: round?.name ?? null,
    nodeIndex: node?.index ?? null,
    home: await team(match.home_team_id),
    away: await team(match.away_team_id),
    games,
    pool: poolId > 0 ? await sources.poolBeatmaps(db, [poolId]) : [],
    playerDiscordIds: players.flatMap((user) => user.discordId ?? []),
    staff: assigned.flatMap(({ role, userId }) => {
      const user = users.find((row) => row.id === userId);
      return user ? [{ role, user }] : [];
    }),
  };
}

/** Only an elimination bracket has someone advancing or winning it all. */
async function bracketOutcome(db: Database, node: typeof bracketNodes.$inferSelect) {
  const [bracket] = await db.select({ type: brackets.type }).from(brackets)
    .where(eq(brackets.id, node.bracket_id)).limit(1);
  if (!bracket || !/single|double|elim/i.test(bracket.type)) return null;
  if (node.next_node_id) {
    const [next] = await db.select({ round_id: bracketNodes.round_id }).from(bracketNodes)
      .where(eq(bracketNodes.id, node.next_node_id)).limit(1);
    const round = next?.round_id ? await readRound(db, next.round_id) : undefined;
    return { final: false, nextStage: round?.name ?? null };
  }
  // A third place match also leads nowhere, but only losers reach it.
  const [feeder] = await db.select({ id: bracketNodes.id }).from(bracketNodes)
    .where(eq(bracketNodes.next_node_id, node.id)).limit(1);
  return feeder ? { final: true, nextStage: null } : null;
}

/** From `since`: the hours looked back and one ahead. */
const SCHEDULE_SPAN_MS = 7 * 60 * 60_000;

/** Matches that changed, ended or were due lately, and the ones with a card still open. */
export async function listMatchesToAnnounce(db: Database, since: Date): Promise<number[]> {
  const rows = await db.select({ id: matches.id }).from(matches).where(or(
    gte(matches.updatedAt, since),
    gte(matches.endedAt, since),
    // Around now: one played on time may not have touched its row yet.
    and(gte(matches.scheduledAt, since), lte(matches.scheduledAt, new Date(since.getTime() + SCHEDULE_SPAN_MS))),
    sql`${matches.result} -> 'announcement_match_results' ->> 'live' = 'true'`,
  )).orderBy(desc(matches.updatedAt)).limit(200);
  return rows.map((row) => row.id);
}
