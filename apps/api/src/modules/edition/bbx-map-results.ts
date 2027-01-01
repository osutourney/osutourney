import { resolveSlotColor } from '@osutourney/contracts';
import {
  columnLabel,
  layoutBracketTree,
  layoutMatchdays,
  resolveSlotSources,
  type BracketLayoutNode,
} from '@osutourney/rules/bracket-layout';
import { isGroupBracket, type GroupTable } from '@osutourney/rules/group-stage';
import { readNodeDraft } from '@osutourney/rules/node-draft';
import {
  type Row,
  LIVE_STATUSES,
  FINISHED_STATUSES,
  str,
  num,
  int,
  record,
  formatNumber,
  formatAccuracy,
  statusBlock,
  phaseBlock,
  whenOf,
  winnerSide,
  type BbxMapContext,
  bestOfLabel,
} from './bbx-map-shared.js';

type MatchScoreRow = {
  index: number; team_id: number | null; score: number; won: boolean; slot: string | null; metadata?: unknown;
  title?: string | null; artist?: string | null; difficulty?: string | null; starRating?: number | null;
};

const stars = (value: number | null | undefined) => (value == null ? null : value.toFixed(2));

/** Maps each side won and the points both added up, null until a map has been played. */
export function matchTotals(rows: MatchScoreRow[], homeId: number | null, awayId: number | null) {
  if (!rows.length) return null;
  const of = (teamId: number | null) => {
    const list = rows.filter((row) => row.team_id === teamId);
    return { won: list.filter((row) => row.won).length, points: formatNumber(list.reduce((sum, row) => sum + row.score, 0), 'en') };
  };
  return { maps: new Set(rows.map((row) => row.index)).size, a: of(homeId), b: of(awayId) };
}

/** Side that took a map, from the `won` flag of each side's score. */
function gameWinner(home: MatchScoreRow | undefined, away: MatchScoreRow | undefined) {
  if (home?.won) return 'a' as const;
  return away?.won ? 'b' as const : null;
}

/** Maps played in a match, one row per map, home side first. */
export function mapGames(
  rows: MatchScoreRow[], homeId: number | null, awayId: number | null, slotColors?: Record<string, string>,
) {
  const byIndex = new Map<number, MatchScoreRow[]>();
  for (const row of rows) byIndex.set(row.index, [...(byIndex.get(row.index) ?? []), row]);
  return [...byIndex.entries()].sort(([a], [b]) => a - b).map(([index, list]) => {
    const home = list.find((row) => row.team_id === homeId);
    const away = list.find((row) => row.team_id === awayId);
    const slot = list.find((row) => row.slot)?.slot ?? null;
    return {
      number: index + 1,
      slot,
      slotColor: slot ? resolveSlotColor(slot, slotColors) : null,
      title: list.find((row) => row.title)?.title ?? null,
      artist: list.find((row) => row.artist)?.artist ?? null,
      difficulty: list.find((row) => row.difficulty)?.difficulty ?? null,
      starRating: stars(list.find((row) => row.starRating != null)?.starRating),
      coverUrl: str(record(list.find((row) => row.metadata)?.metadata).coverUrl),
      margin: home && away ? formatNumber(Math.abs(home.score - away.score), 'en') : null,
      aScore: home ? formatNumber(home.score, 'en') : null,
      bScore: away ? formatNumber(away.score, 'en') : null,
      winner: gameWinner(home, away),
    };
  });
}

const PHASE_SIDES: Partial<Record<string, 'a' | 'b'>> = { red: 'a', blue: 'b' };

/** Protects, bans and picks of the match draft, in that order. */
export function mapRundown(
  match: Row, homeName: string, awayName: string, scores: MatchScoreRow[] = [], slotColors?: Record<string, string>,
) {
  const draft = readNodeDraft(match.statistics) ?? readNodeDraft(match) ?? readNodeDraft(match.result);
  if (!draft) return [];
  // Each pick is played once, so its slot finds the map's scores.
  const homeId = int(match.home_team_id);
  const awayId = int(match.away_team_id);
  const plays = draft.phases.filter((phase) => phase.type === 'play' || phase.type === 'tiebreaker');
  const outcome = (slot: string | null, index: number) => {
    const rows = slot ? scores.filter((row) => row.slot === slot) : [];
    const winnerId = rows.find((row) => row.won)?.team_id ?? null;
    const play = plays[index];
    const phaseSide = play?.status === 'done' ? play.side : undefined;
    // The scores decide; without them, the side the draft recorded.
    const winner = winnerSide(winnerId, homeId, awayId) ?? (phaseSide ? PHASE_SIDES[phaseSide] ?? null : null);
    const meta = record(rows[0]?.metadata);
    return {
      winner,
      winnerTeam: winner ? { a: homeName, b: awayName }[winner] : null,
      played: winner != null || play?.status === 'done' || rows.length > 0,
      coverUrl: str(meta.coverUrl) ?? str(meta.cover_url),
    };
  };
  const pending = { winner: null, winnerTeam: null, played: false, coverUrl: null };
  const entries = (kind: 'protect' | 'ban' | 'pick', list: Array<{ side?: unknown; slot?: unknown }>) =>
    list.map((entry, index) => {
      const side = entry.side === 'blue' ? 'b' as const : 'a' as const;
      return {
        kind,
        labelKey: `edition.rundown${kind.charAt(0).toUpperCase()}${kind.slice(1)}`,
        label: null,
        side,
        team: side === 'a' ? homeName : awayName,
        slot: str(entry.slot),
        slotColor: str(entry.slot) ? resolveSlotColor(str(entry.slot)!, slotColors) : null,
        ...(kind === 'pick' ? outcome(str(entry.slot), index) : pending),
      };
    });
  return [...entries('protect', draft.protects), ...entries('ban', draft.bans), ...entries('pick', draft.picks)];
}

/* ------------------------------------------------------- competition blocks */

type LadderBoardLike = { divisions?: Array<Row & { teams?: Row[] }> };

/** Ladder board → `[standings]` groups. Single-division editions show only the first one. */
export function mapStandings(board: unknown, ctx: BbxMapContext, multiDivision: boolean) {
  const list = (record(board) as LadderBoardLike).divisions ?? [];
  return (multiDivision ? list : list.slice(0, 1)).map((division, position) => ({
    division: {
      id: int(division.id) ?? 0,
      name: str(division.name) ?? '',
      slug: str(division.code),
      color: str(division.color),
    },
    level: int(division.level) ?? position + 1,
    capacity: int(division.capacity),
    rows: (division.teams ?? []).map((team, index) => {
      const id = int(team.id) ?? 0;
      return {
        id,
        rank: int(team.position) ?? index + 1,
        name: str(team.name) ?? `#${id}`,
        image: str(team.logo_url) ?? str(ctx.teams.get(id)?.logoUrl),
        href: `${ctx.base}/teams/${id}`,
        points: num(team.points) ?? 0,
      };
    }),
  }));
}

/** Rows of a group table, ranked by the server with the rules of the division. */
export function mapGroupRows(table: GroupTable | undefined, ctx: BbxMapContext) {
  return (table?.rows ?? []).map((row) => ({
    id: row.teamId,
    rank: row.rank,
    name: str(ctx.teams.get(row.teamId)?.name) ?? `#${row.teamId}`,
    image: str(ctx.teams.get(row.teamId)?.logoUrl),
    href: `${ctx.base}/teams/${row.teamId}`,
    played: row.played,
    wins: row.wins,
    losses: row.losses,
    maps: `${row.mapsWon}-${row.mapsLost}`,
    mapDiff: row.mapDiff > 0 ? `+${row.mapDiff}` : String(row.mapDiff),
    destination: row.destination === 'out' ? null : row.destination,
  }));
}

type GroupRow = ReturnType<typeof mapGroupRows>[number];

/** Runs of places with the same destination: `1-2` to the winners bracket, `3-4` to the losers one. */
export function groupZones(rows: Pick<GroupRow, 'rank' | 'destination'>[]) {
  const zones: { from: number; to: number; destination: NonNullable<GroupRow['destination']> }[] = [];
  for (const { rank, destination } of [...rows].sort((a, b) => a.rank - b.rank)) {
    const last = zones.at(-1);
    if (!destination) continue;
    if (last?.destination === destination && rank - last.to <= 1) last.to = rank;
    else zones.push({ from: rank, to: rank, destination });
  }
  return zones.map(({ from, to, destination }) => ({
    value: `${from}-${to}`,
    labelKey: destination === 'winners' ? 'edition.groupToWinners' : 'edition.groupToLosers',
    label: null,
  }));
}

/**
 * Part of a double elimination each match is in: the losers bracket starts with those a loser
 * drops to, and the final is where both meet.
 */
export function bracketSides(nodes: BracketLayoutNode[]): Map<string, 'upper' | 'lower' | 'final'> {
  const sides = new Map<string, 'upper' | 'lower' | 'final'>();
  const sideOf = (id: string): 'upper' | 'lower' | 'final' => {
    const known = sides.get(id);
    if (known) return known;
    sides.set(id, 'upper'); // Also ends a loop in broken data.
    const feeders = nodes.filter((node) => node.next_node_id === id).map((node) => sideOf(node.id));
    const lower = feeders.includes('lower');
    const upper = feeders.some((side) => side !== 'lower');
    const dropped = nodes.some((node) => node.loser_next_node_id === id);
    const resolveSide = () => {
      if (lower && upper) return 'final';
      if (lower || (dropped && !upper)) return 'lower';
      return feeders.includes('final') ? 'final' : 'upper';
    };
    const side = resolveSide();
    sides.set(id, side);
    return side;
  };
  for (const node of nodes) sideOf(node.id);
  return sides;
}

type BracketsBundleLike = {
  brackets?: unknown;
  nodesByBracketId?: Record<string, unknown[]>;
  matches?: unknown;
  groupTables?: unknown;
};

/** Brackets of the edition: the list, the selected one laid out in columns and the group tables. */
export function mapBrackets(bundle: BracketsBundleLike, ctx: BbxMapContext, viewUrl: string, selected?: number) {
  const rows = (value: unknown) => (Array.isArray(value) ? value as Row[] : []);
  const all = rows(bundle.brackets);
  const nodesOf = (id: number) => rows(bundle.nodesByBracketId?.[String(id)]);
  // The groups have their own view: the bracket opens first when both exist.
  const first = all.find((bracket) => !isGroupBracket(bracket)) ?? all[0];
  const activeId = all.some((b) => int(b.id) === selected) ? selected! : int(first?.id);
  const tables = new Map((Array.isArray(bundle.groupTables) ? bundle.groupTables as GroupTable[] : [])
    .map((table) => [table.bracket_id, table]));
  const matchByNode = new Map<number, Row>();
  for (const match of rows(bundle.matches)) {
    const nodeId = int(match.bracket_node_id);
    if (nodeId != null) matchByNode.set(nodeId, match);
  }
  const summaries = all.map((bracket) => {
    const id = int(bracket.id) ?? 0;
    return {
      id,
      name: str(bracket.name) ?? `#${id}`,
      isGroups: isGroupBracket(bracket),
      divisionId: int(bracket.division_id),
      href: `${viewUrl}?bracket=${id}`,
      active: id === activeId,
    };
  });
  const groups = summaries
    .filter((bracket) => bracket.isGroups)
    .map((bracket) => {
      const rows = mapGroupRows(tables.get(bracket.id), ctx);
      return { id: bracket.id, name: bracket.name, rows, zones: groupZones(rows) };
    });

  const active = summaries.find((bracket) => bracket.active);
  if (!active) return { brackets: summaries, bracket: null, groups };
  const nodes = nodesOf(active.id);
  const layoutNodes = nodes.map((node): BracketLayoutNode & { row: Row } => ({
    id: String(node.id),
    index: int(node.index) ?? 0,
    next_node_id: node.next_node_id == null ? null : String(node.next_node_id),
    loser_next_node_id: node.loser_next_node_id == null ? null : String(node.loser_next_node_id),
    roundLabel: str(ctx.rounds.get(int(node.round_id) ?? -1)?.name),
    state: record(node.state),
    row: node,
  }));
  const layout = active.isGroups ? layoutMatchdays(layoutNodes) : layoutBracketTree(layoutNodes);
  const indexOf = new Map(layoutNodes.map((node) => [node.id, node.index ?? 0]));
  const sides = bracketSides(layoutNodes);
  const columns = layout.rounds.flatMap((round) =>
    (active.isGroups
      ? [{ title: round.label, side: null, nodes: round.nodes }]
      : (['upper', 'lower', 'final'] as const).map((name) => ({
          // A depth holds both halves, so each column takes its title from its own matches.
          side: name,
          nodes: round.nodes.filter((node) => sides.get(node.id) === name),
        })).map((column) => ({ ...column, title: columnLabel(column.nodes, round.label) }))
    ).filter(({ nodes: list }) => list.length));
  const side = (teamId: number | null) => ({
    name: teamId == null ? null : str(ctx.teams.get(teamId)?.name) ?? `#${teamId}`,
    image: teamId == null ? null : str(ctx.teams.get(teamId)?.logoUrl),
  });
  const rounds = columns.map((round) => ({
    ...round,
    nodes: round.nodes.map(({ row, ...node }) => {
      const id = int(row.id) ?? 0;
      const state = record(row.state);
      const match = matchByNode.get(id);
      const result = record(match?.result);
      const homeId = int(state.home_team_id) ?? int(match?.home_team_id);
      const awayId = int(state.away_team_id) ?? int(match?.away_team_id);
      const winnerId = int(state.winner_team_id) ?? int(match?.winner_team_id);
      const aScore = int(result.home_score) ?? int(state.home_score);
      const bScore = int(result.away_score) ?? int(state.away_score);
      const sources = resolveSlotSources(node.id, layoutNodes);
      const source = (from: typeof sources.home) =>
        (from?.index == null ? null : { kind: from.kind, index: from.index });
      const status = str(match?.status) ?? str(row.status) ?? (winnerId == null ? 'pending' : 'completed');
      return {
        id,
        index: int(row.index) ?? 0,
        a: side(homeId).name,
        b: side(awayId).name,
        aScore: aScore == null ? null : String(aScore),
        bScore: bScore == null ? null : String(bScore),
        aImage: side(homeId).image,
        bImage: side(awayId).image,
        winner: winnerSide(winnerId, homeId, awayId),
        ...statusBlock('match', status),
        ...phaseBlock(status, match?.scheduledAt, homeId != null && awayId != null, ctx),
        scheduledAt: whenOf(match?.scheduledAt, ctx),
        isLive: LIVE_STATUSES.has(status),
        isFinished: FINISHED_STATUSES.has(status) || winnerId != null,
        bestOfLabel: bestOfLabel(ctx, int(row.round_id)),
        href: match ? `${ctx.base}/matches/${int(match.id)}` : null,
        aSource: homeId == null ? source(sources.home) : null,
        bSource: awayId == null ? source(sources.away) : null,
        winnerTo: indexOf.get(node.next_node_id ?? '') ?? null,
        loserTo: indexOf.get(node.loser_next_node_id ?? '') ?? null,
      };
    }),
  }));
  const groupStandings = active.isGroups ? mapGroupRows(tables.get(active.id), ctx) : [];
  return {
    brackets: summaries,
    bracket: { ...active, rounds, groupStandings, zones: groupZones(groupStandings) },
    groups,
  };
}

export type MvpRoundLike = Row & { standings?: Row[] };

export function mapMvpRounds(rounds: MvpRoundLike[], ctx: BbxMapContext) {
  return rounds.map((round) => ({
    roundId: int(round.round_id) ?? 0,
    roundName: str(round.round_name) ?? '',
    weekLabel: str(round.week_label),
    rows: (round.standings ?? []).map((row, index) => {
      const playerId = int(row.player_id);
      const avg = num(row.avgScore);
      return {
        rank: int(row.rank) ?? index + 1,
        name: str(row.username) ?? (playerId == null ? '—' : `#${playerId}`),
        team: str(row.team_name),
        href: playerId == null ? null : `${ctx.base}/players/${playerId}`,
        avgScoreLabel: avg == null ? '—' : formatNumber(Math.round(avg), ctx.lng),
        accuracyLabel: formatAccuracy(num(row.accuracy)),
        mapsPlayed: int(row.mapsPlayed) ?? 0,
      };
    }),
  }));
}

/**
 * Players of the rounds shown, by average score. The API ranks the best ones of each round, so
 * a player's rounds are averaged weighing the maps played in each.
 */
export function mapStatsPlayers(rounds: MvpRoundLike[], ctx: BbxMapContext) {
  type Tally = { id: number; name: string; team: string | null; maps: number; score: number; accuracy: number; rated: number };
  const byPlayer = new Map<number, Tally>();
  for (const row of rounds.flatMap((round) => round.standings ?? [])) {
    const id = int(row.player_id);
    const score = num(row.avgScore);
    if (id == null || score == null) continue;
    const maps = Math.max(1, int(row.mapsPlayed) ?? 1);
    const tally = byPlayer.get(id)
      ?? { id, name: str(row.username) ?? `#${id}`, team: str(row.team_name), maps: 0, score: 0, accuracy: 0, rated: 0 };
    tally.maps += maps;
    tally.score += score * maps;
    const accuracy = num(row.accuracy);
    if (accuracy != null) {
      tally.accuracy += (accuracy <= 1 ? accuracy * 100 : accuracy) * maps;
      tally.rated += maps;
    }
    byPlayer.set(id, tally);
  }
  return [...byPlayer.values()]
    .sort((a, b) => b.score / b.maps - a.score / a.maps || a.name.localeCompare(b.name))
    .map((tally, index) => {
      const accuracy = tally.rated ? tally.accuracy / tally.rated : null;
      return {
        rank: index + 1,
        name: tally.name,
        team: tally.team,
        href: `${ctx.base}/players/${tally.id}`,
        avgScoreLabel: formatNumber(Math.round(tally.score / tally.maps), ctx.lng),
        accuracyLabel: accuracy == null ? '—' : `${accuracy.toFixed(2)}%`,
        accuracyPercent: accuracy == null ? 0 : Math.max(0, Math.min(100, Math.round(accuracy))),
        mapsPlayed: tally.maps,
      };
    });
}
