/** "My team": the next match, what is at stake in it and what the visitor still has to do. */
import {
  missingTiersLabel, readRosterRules, teamComposition,
  type BbxEditionContext, type BbxLine, type BbxMe, type FormatLine, type TierCount,
} from '@osutourney/contracts';
import {
  bracketNodes, editions, matches, rounds, scheduleRequests, teams, tournaments, userAvailabilities, type Database,
} from '@osutourney/database';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { publicMatches } from '../competition/site-rounds.js';
import { contextTimeZone, editionRosterMin, mapMatch } from './build-bbx-context.js';

type MatchBlock = ReturnType<typeof mapMatch>;
type NodeRow = { id: number; round_id: number | null; next_node_id: number | null; loser_next_node_id: number | null; state: unknown };
type Task = BbxLine & { href: string | null };

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const line = (key: string, vars: FormatLine['vars'] = {}): BbxLine => ({ labelKey: `edition.agenda.${key}`, labelVars: vars, label: null });

/** Live now, else the first one with a date, else the first one drawn. */
export function pickNextMatch<T extends Pick<MatchBlock, 'id' | 'isLive' | 'isFinished' | 'winner' | 'scheduledAt'>>(list: readonly T[]): T | null {
  const open = list.filter((match) => !match.isFinished && match.winner == null);
  const at = (match: T) => (match.isLive ? 0 : match.scheduledAt ? Date.parse(match.scheduledAt.at) : Infinity);
  return [...open].sort((a, b) => (at(a) === at(b) ? a.id - b.id : at(a) - at(b)))[0] ?? null;
}

/**
 * What a win and a loss mean for `teamId`. In the first of two grand finals only the team
 * from winners (home) can lose without being out.
 */
export function matchOutcomes(
  node: NodeRow | null,
  teamId: number,
  nodes: ReadonlyMap<number, NodeRow>,
  roundName: (roundId: number | null) => string | null,
): BbxLine[] {
  if (!node) return [];
  const state = object(node.state);
  if (state.side === 'group') return [line('group')];
  const next = node.next_node_id == null ? null : nodes.get(node.next_node_id) ?? null;
  const loserNext = node.loser_next_node_id == null ? null : nodes.get(node.loser_next_node_id) ?? null;
  const place = (target: NodeRow) => roundName(target.round_id);

  if (next && object(next.state).side === 'grand_reset') {
    const fromWinners = Number(state.home_team_id) === teamId;
    return fromWinners ? [line('winChampion'), line('loseReset')] : [line('winReset'), line('loseFinal')];
  }
  if (!next) return [line('winChampion'), line('loseFinal')];
  const nextRound = place(next);
  const loserRound = loserNext && place(loserNext);
  return [
    nextRound ? line('winRound', { round: nextRound }) : line('win'),
    loserNext
      ? loserRound ? line('loseRound', { round: loserRound }) : line('loseLosers')
      : line('loseOut'),
  ];
}

export function teamTasks(input: {
  base: string;
  editionStatus: string;
  livePace: boolean;
  isCaptain: boolean;
  /** Players the team still needs to reach the minimum roster. */
  missingPlayers: number;
  /** "1×T3": tiers the team still has to fill; empty when complete. */
  missingTiers: string;
  joinRequests: number;
  /** Times other captains proposed for the matches of the team. */
  proposals: number;
  hasAvailability: boolean;
  /** Rival of the next match when it has no date and nobody proposed one. */
  undatedRival: string | null;
}): Task[] {
  if (input.editionStatus === 'completed' || input.editionStatus === 'archived') return [];
  const task = (key: string, href: string | null, vars?: FormatLine['vars']): Task => ({ ...line(`tasks.${key}`, vars), href });
  const freeAgents = `${input.base}/free-agents`;
  const scheduling = `${input.base}/my-team/scheduling`;
  const tasks: Task[] = [];
  if (input.isCaptain) {
    if (input.missingPlayers > 0) tasks.push(task('players', freeAgents, { count: input.missingPlayers }));
    if (input.missingTiers) tasks.push(task('tiers', freeAgents, { tiers: input.missingTiers }));
    if (input.joinRequests > 0) tasks.push(task('requests', null, { count: input.joinRequests }));
  }
  // Same-day events have no availability nor proposals.
  if (input.livePace) return tasks;
  if (input.isCaptain && input.proposals > 0) tasks.push(task('proposals', scheduling, { count: input.proposals }));
  if (input.isCaptain && input.undatedRival) tasks.push(task('date', null, { team: input.undatedRival }));
  if (!input.hasAvailability) tasks.push(task('availability', `${input.base}/my-team/availability`));
  return tasks;
}

/** "1/2" with a maximum, "0/1+" with only a minimum, "3" without limits. */
export function mapComposition(composition: readonly TierCount[]) {
  return composition.map(({ name, count, min, max, missing }) => ({
    name,
    count,
    countLabel: max != null ? `${count}/${max}` : min > 0 ? `${count}/${min}+` : String(count),
    missing,
  }));
}

export async function buildTeamAgenda(
  db: Database,
  editionId: number,
  me: BbxMe,
  context: Pick<BbxEditionContext, 'lng' | 'edition'>,
): Promise<{ next: NonNullable<BbxMe['next']> | null; tasks: Task[]; composition?: BbxMe['composition'] }> {
  const { teamId, userId } = me;
  if (teamId == null || !me.team) return { next: null, tasks: [] };
  const [[owner], matchRows, availability, requests] = await Promise.all([
    db.select({ edition: editions, tournamentSettings: tournaments.settings }).from(editions)
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id)).where(eq(editions.id, editionId)).limit(1),
    db.select().from(matches).where(and(
      eq(matches.edition_id, editionId), or(eq(matches.home_team_id, teamId), eq(matches.away_team_id, teamId)),
    )),
    db.select({ id: userAvailabilities.id }).from(userAvailabilities).where(and(
      eq(userAvailabilities.user_id, userId),
      or(isNull(userAvailabilities.edition_id), eq(userAvailabilities.edition_id, editionId)),
    )).limit(1),
    db.select({
      requested_by: scheduleRequests.requested_by, status: scheduleRequests.status, payload: scheduleRequests.payload,
    }).from(scheduleRequests)
      .where(and(
        eq(scheduleRequests.edition_id, editionId),
        eq(scheduleRequests.type, 'bracket_propose_time'),
        inArray(scheduleRequests.status, ['pending', 'peer_accepted']),
      )),
  ]);
  if (!owner) return { next: null, tasks: [] };
  const composition = teamComposition(readRosterRules(owner.edition.settings), me.team.players.map((player) => player.tier));

  // The matches of the team name their nodes; the nodes after them name the rounds at stake.
  const nodesById = async (ids: Array<number | null>): Promise<NodeRow[]> => {
    const known = ids.filter((id): id is number => id != null);
    return known.length ? db.select().from(bracketNodes).where(inArray(bracketNodes.id, known)) : [];
  };
  const own = await nodesById(matchRows.map((row) => row.bracket_node_id));
  const after = await nodesById(own.flatMap((node) => [node.next_node_id, node.loser_next_node_id]));
  const nodes = new Map([...own, ...after].map((node) => [node.id, node]));
  const roundIds = [...new Set([...matchRows, ...nodes.values()].flatMap((row) => row.round_id ?? []))];
  const teamIds = [...new Set(matchRows.flatMap((row) => [row.home_team_id, row.away_team_id]).filter((id) => id != null))];
  const [roundRows, teamRows] = await Promise.all([
    roundIds.length ? db.select().from(rounds).where(inArray(rounds.id, roundIds)) : [],
    teamIds.length ? db.select().from(teams).where(inArray(teams.id, teamIds)) : [],
  ]);
  const roundMap = new Map(roundRows.map((row) => [row.id, row]));
  const visible = publicMatches(matchRows, roundRows);
  const next = pickNextMatch(visible.map((row) => mapMatch(row, {
    lng: context.lng,
    base: context.edition.href,
    teams: new Map(teamRows.map((row) => [row.id, row])),
    rounds: roundMap,
    editionSettings: owner.edition.settings,
    timeZone: contextTimeZone(owner.tournamentSettings, owner.edition.settings),
  })));

  // Proposals name the bracket node or the lobby of the match they are for.
  const isFor = (request: { payload: unknown }, row: { bracket_node_id: number | null; lobby_id: number | null }) => {
    const payload = object(request.payload);
    return (row.bracket_node_id != null && Number(payload.bracket_node_id) === row.bracket_node_id)
      || (row.lobby_id != null && Number(payload.lobby_id) === row.lobby_id);
  };
  const pending = visible.filter((row) => row.winner_team_id == null);
  const waiting = requests.filter((request) =>
    request.status === 'pending' && request.requested_by !== userId && pending.some((row) => isFor(request, row)));
  const nextRow = next && visible.find((row) => row.id === next.id)!;
  const nextProposed = nextRow != null && requests.some((request) => isFor(request, nextRow));
  const rival = next && (next.home?.id === teamId ? next.away : next.home);
  return {
    next: next && nextRow ? {
      match: next,
      outcomes: matchOutcomes(
        nextRow.bracket_node_id == null ? null : nodes.get(nextRow.bracket_node_id) ?? null,
        teamId,
        nodes,
        (id) => (id == null ? null : roundMap.get(id)?.name ?? null),
      ),
    } : null,
    composition: mapComposition(composition),
    tasks: teamTasks({
      base: context.edition.href,
      editionStatus: context.edition.status,
      livePace: context.edition.livePace,
      isCaptain: me.isCaptain,
      missingPlayers: Math.max(0, editionRosterMin(owner.edition) - me.team.players.length),
      missingTiers: missingTiersLabel(composition),
      joinRequests: me.invites?.requests.length ?? 0,
      proposals: waiting.length,
      hasAvailability: availability.length > 0,
      undatedRival: next && !next.isLive && !next.scheduledAt && !nextProposed ? rival?.name ?? null : null,
    }),
  };
}
