import {
  BBX_CONTEXT_VERSION,
  BBX_EDITION_VIEWS,
  STAFF_APPLY_ROLES,
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
  enabledEditionSections,
  formatBestOfForRound,
  humanizeOptionValue,
  isIndividualEdition,
  isRegistrationOpen,
  isStaffRegistrationOpen,
  layoutBracketTree,
  readMatchMeta,
  readNodeDraft,
  resolveEditionBrandColor,
  resolveEditionBrandMedia,
  resolveEditionModules,
  statusBadgeType,
  statusLabelKey,
  type BbxDivision,
  type BbxEditionContext,
  type BbxEditionContextQuery,
  type BbxLng,
  type BbxMe,
  type BbxSource,
  type BbxTournamentContext,
  type BracketLayoutNode,
  type SiteBundleSource,
} from '@osutourney/contracts';
import { deriveRoundStatus } from '@osutourney/competition';
import { beatmaps, divisions, matchScores, tournaments, users, type Database } from '@osutourney/database';
import {
  DrizzleEditionRepository,
  DrizzleSitePageRepository,
  getEditionViewer,
  listSitePages,
  listVisibleEditionsByTournament,
} from '@osutourney/edition';
import { listSitePlayers, type RosterService } from '@osutourney/roster';
import { DomainError } from '@osutourney/domain-kit';
import { SiteStatsVisibilityError, type StatsService } from '@osutourney/stats';
import { asc, eq } from 'drizzle-orm';
import { buildSiteBracketsBundle } from '../competition/build-site-brackets-bundle.js';
import { buildFilters, filterRows, listParams, paginate, sortByProximity } from './bbx-lists.js';
import { buildSiteBundle, type SiteBundleDeps } from './build-site-bundle.js';

/* ------------------------------------------------------------ pure formatting */

type Row = Record<string, unknown>;
type When = { at: string; label: string } | null;

const LIVE_STATUSES = new Set(['live', 'in_progress', 'ongoing', 'playing', 'running', 'lobby_open', 'locked']);
const FINISHED_STATUSES = new Set(['completed', 'finished', 'done', 'forfeit', 'closed', 'scores_locked', 'cancelled', 'canceled']);

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;
const num = (value: unknown): number | null => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const int = (value: unknown): number | null => {
  const n = num(value);
  return n != null && Number.isInteger(n) ? n : null;
};
const record = (value: unknown): Row =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];

/** ISO + "21 dic 2026, 18:00 UTC" in `lng`. Templates never format dates themselves. */
export function formatWhen(value: unknown, lng: BbxLng): When {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const label = new Intl.DateTimeFormat(lng, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
    .format(date);
  return { at: date.toISOString(), label: `${label} UTC` };
}

export function formatRank(rank: number | null, lng: BbxLng): string | null {
  return rank == null ? null : `#${new Intl.NumberFormat(lng).format(rank)}`;
}

export function flagUrl(countryCode: string | null): string | null {
  const code = countryCode?.trim().toLowerCase();
  return code && /^[a-z]{2}$/.test(code) ? `https://flagcdn.com/h40/${code}.png` : null;
}

export function formatMods(mods: string[]): string {
  return mods.length ? mods.map((mod) => mod.toUpperCase()).join('+') : 'NM';
}

export function formatNumber(value: number, lng: BbxLng): string {
  return new Intl.NumberFormat(lng, { maximumFractionDigits: 0 }).format(value);
}

/** 0.9734 or 97.34 → "97.34%". */
export function formatAccuracy(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(value <= 1 ? value * 100 : value).toFixed(2)}%`;
}

/** A status with its tone and the catalog key of its text (or the text, when it has no key). */
export function statusBlock(kind: Parameters<typeof statusLabelKey>[0], status: string) {
  const labelKey = statusLabelKey(kind, status);
  return {
    status,
    statusTone: statusBadgeType(kind, status),
    statusLabelKey: labelKey,
    statusLabel: labelKey ? null : humanizeOptionValue(status),
  };
}

export type BbxMapContext = {
  lng: BbxLng;
  /** Absolute edition base URL: `https://…/es/tournaments/1/editions/2`. */
  base: string;
  teams: Map<number, Row>;
  rounds: Map<number, Row>;
  /** Edition status and current time: rounds have no stored status, it follows from both. */
  editionStatus?: string;
  now?: Date;
  /** Edition settings, for the best-of cascade. */
  editionSettings?: unknown;
  /** Published mappools, to link each round to its pool. */
  mappools?: Row[];
};

/** First `http(s)` URL among `keys` of `row.result` and `row`. */
function urlOf(row: Row, ...keys: string[]): string | null {
  const result = record(row.result);
  for (const key of keys) {
    const value = str(result[key]) ?? str(row[key]);
    if (value && /^https?:\/\//i.test(value)) return value;
  }
  return null;
}

function roundMappool(roundId: number, settings: unknown, ctx: BbxMapContext) {
  const pools = ctx.mappools ?? [];
  const linked = int(record(settings).mappool_id) ?? int(record(settings).mappoolId);
  const pool = pools.find((row) => int(row.id) === linked) ?? pools.find((row) => int(row.round_id) === roundId);
  if (!pool) return null;
  const id = int(pool.id) ?? 0;
  return { id, name: str(pool.name) ?? `#${id}`, href: `${ctx.base}/mappools/${id}` };
}

function bestOfLabel(ctx: BbxMapContext, roundId: number | null): string | null {
  const round = roundId == null ? undefined : ctx.rounds.get(roundId);
  if (!round && ctx.editionSettings == null) return null;
  const label = str(formatBestOfForRound(round?.settings, ctx.editionSettings));
  // The shared helper writes "—" when no best-of is configured; here that is no label.
  return label === '—' ? null : label;
}

export function editionBaseUrl(frontendUrl: string, lng: BbxLng, tournamentId: number, editionId: number) {
  return `${frontendUrl.replace(/\/+$/, '')}/${lng}/tournaments/${tournamentId}/editions/${editionId}`;
}

function teamRef(ctx: BbxMapContext, id: number | null) {
  if (id == null) return null;
  const team = ctx.teams.get(id);
  return {
    id,
    name: str(team?.name) ?? `#${id}`,
    logoUrl: str(team?.logoUrl),
    href: `${ctx.base}/teams/${id}`,
  };
}

/** Division of a row, or the one of its round. */
function divisionOf(row: Row, ctx: BbxMapContext): number | null {
  const roundId = int(row.round_id);
  return int(row.division_id) ?? (roundId == null ? null : int(ctx.rounds.get(roundId)?.division_id));
}

export function mapRound(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const status = str(row.status)
    ?? (ctx.editionStatus ? deriveRoundStatus(row, ctx.editionStatus, ctx.now) : 'pending');
  return {
    id,
    name: str(row.name) ?? `#${id}`,
    index: int(row.index) ?? 0,
    divisionId: int(row.division_id),
    ...statusBlock('round', status),
    isLive: LIVE_STATUSES.has(status),
    isFinished: FINISHED_STATUSES.has(status),
    startsAt: formatWhen(row.startsAt, ctx.lng),
    endsAt: formatWhen(row.endsAt, ctx.lng),
    bestOfLabel: bestOfLabel(ctx, id),
    mappool: roundMappool(id, row.settings, ctx),
    href: `${ctx.base}/rounds#round-${id}`,
  };
}

export function mapMatch(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const result = record(row.result);
  const homeId = int(row.home_team_id);
  const awayId = int(row.away_team_id);
  const winnerId = int(row.winner_team_id);
  const homeScore = int(result.home_score);
  const awayScore = int(result.away_score);
  const status = str(row.status) ?? 'scheduled';
  const roundId = int(row.round_id);
  const side = (teamId: number | null, score: number | null) => {
    const ref = teamRef(ctx, teamId);
    return ref ? { ...ref, score, isWinner: winnerId != null && winnerId === teamId } : null;
  };
  return {
    id,
    roundId,
    roundName: roundId == null ? null : str(ctx.rounds.get(roundId)?.name),
    divisionId: divisionOf(row, ctx),
    ...statusBlock('match', status),
    isLive: LIVE_STATUSES.has(status),
    isFinished: FINISHED_STATUSES.has(status),
    bestOf: int(row.bestOf),
    bestOfLabel: int(row.bestOf) != null ? `BO${int(row.bestOf)}` : bestOfLabel(ctx, roundId),
    scheduledAt: formatWhen(row.scheduledAt, ctx.lng),
    home: side(homeId, homeScore),
    away: side(awayId, awayScore),
    scoreLabel: homeScore != null && awayScore != null ? `${homeScore} - ${awayScore}` : 'vs',
    winner: winnerId == null ? null : winnerId === homeId ? 'a' as const : winnerId === awayId ? 'b' as const : null,
    streamUrl: urlOf(row, 'streamUrl', 'stream_url'),
    vodUrl: urlOf(row, 'vodUrl', 'vod_url'),
    href: `${ctx.base}/matches/${id}`,
  };
}

export function mapTeam(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const averageRank = num(row.averageRank);
  const captain = str(row.captainUsername);
  return {
    ...teamRef(ctx, id)!,
    name: str(row.name) ?? `#${id}`,
    logoUrl: str(row.logoUrl),
    ...statusBlock('team', str(row.status) ?? 'active'),
    bannerUrl: str(record(row.settings).banner),
    seed: int(row.seed),
    averageRank,
    averageRankLabel: formatRank(averageRank == null ? null : Math.round(averageRank), ctx.lng),
    countries: strings(row.countries),
    divisionId: int(row.division_id),
    captain: captain ? { username: captain, avatarUrl: str(row.captainAvatarUrl) } : null,
  };
}

export function mapPlayer(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const osuId = str(row.osuId);
  const countryCode = str(row.countryCode) ?? str(row.country);
  const rank = int(row.rank);
  const teamId = int(row.team_id);
  const status = str(row.status) ?? 'registered';
  return {
    id,
    username: str(row.username) ?? `#${id}`,
    avatarUrl: str(row.avatarUrl),
    osuUrl: osuId ? `https://osu.ppy.sh/users/${encodeURIComponent(osuId)}` : null,
    countryCode,
    flagUrl: flagUrl(countryCode),
    rank,
    rankLabel: formatRank(rank, ctx.lng),
    ...statusBlock('player', status),
    isReserve: row.isReserve === true,
    isCaptain: teamId != null && int(row.user_id) != null && int(ctx.teams.get(teamId)?.captain_id) === int(row.user_id),
    divisionId: int(row.division_id) ?? (teamId == null ? null : int(ctx.teams.get(teamId)?.division_id)),
    team: teamRef(ctx, teamId),
    href: `${ctx.base}/players/${id}`,
  };
}

export function mapStaff(row: Row) {
  const countryCode = str(row.countryCode);
  return {
    id: int(row.id) ?? 0,
    username: str(row.username) ?? '',
    avatarUrl: str(row.avatarUrl),
    countryCode,
    flagUrl: flagUrl(countryCode),
    roles: strings(row.roles),
  };
}

export function mapBeatmap(row: Row) {
  const osuId = str(row.osuBeatmapId) ?? (int(row.osuBeatmapId) != null ? String(row.osuBeatmapId) : null);
  const meta = record(row.metadata);
  const mods = strings(row.mods);
  const stars = num(row.starRating);
  return {
    id: int(row.id) ?? 0,
    osuBeatmapId: osuId,
    slot: str(row.slot) ?? '',
    title: str(row.title),
    artist: str(row.artist),
    difficulty: str(row.difficulty),
    mapper: str(row.mapper),
    mods,
    modsLabel: formatMods(mods),
    starRating: stars,
    starLabel: stars == null ? null : `${stars.toFixed(2)}★`,
    osuUrl: osuId ? `https://osu.ppy.sh/b/${encodeURIComponent(osuId)}` : null,
    coverUrl: str(meta.coverUrl) ?? str(meta.cover_url),
  };
}

export function mapMappool(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const roundId = int(row.round_id);
  return {
    id,
    name: str(row.name) ?? `#${id}`,
    roundId,
    roundName: roundId == null ? null : str(ctx.rounds.get(roundId)?.name),
    beatmaps: (Array.isArray(row.beatmaps) ? row.beatmaps as Row[] : []).map(mapBeatmap),
    href: `${ctx.base}/mappools/${id}`,
  };
}

export function mapLobby(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const status = str(row.status) ?? 'scheduled';
  const settings = record(row.settings);
  const externalId = str(row.externalId) ?? str(row.external_id);
  const roundId = int(row.round_id);
  const people = Array.isArray(row.participants) ? row.participants : Array.isArray(settings.participants) ? settings.participants : [];
  return {
    id,
    name: str(row.name) ?? `#${id}`,
    roundId,
    roundName: roundId == null ? null : str(ctx.rounds.get(roundId)?.name),
    divisionId: divisionOf(row, ctx),
    roomUrl: urlOf({ ...settings, result: {} }, 'mpLink', 'mp_link', 'roomUrl', 'room_url')
      ?? (externalId && /^\d+$/.test(externalId) ? `https://osu.ppy.sh/community/matches/${externalId}` : null),
    participants: people
      .map((person) => (typeof person === 'string' ? person : str(record(person).username) ?? str(record(person).name)))
      .filter((name): name is string => Boolean(name)),
    ...statusBlock('lobby', status),
    isLive: LIVE_STATUSES.has(status),
    isFinished: FINISHED_STATUSES.has(status),
    scheduledAt: formatWhen(row.scheduledAt, ctx.lng),
    href: `${ctx.base}/lobbies#lobby-${id}`,
  };
}

/** Public site segment of each view (detail views live under their list). */
const VIEW_SEGMENTS: Partial<Record<BbxEditionContextQuery['view'], string>> = {
  schedule: 'schedule', matches: 'matches', standings: 'standings', brackets: 'brackets',
  groups: 'groups', teams: 'teams', players: 'players', staff: 'staff', mappools: 'mappools',
  rounds: 'rounds', lobbies: 'lobbies', stats: 'stats', free_agents: 'free-agents',
  register: 'register', screening: 'screening', my_team: 'my-team',
};

/** Site-bundle sources a set of bbx sources needs (detail views reuse the lists). */
export function bundleSourcesFor(sources: BbxSource[]): SiteBundleSource[] {
  const need = new Set<SiteBundleSource>();
  for (const source of sources) {
    if (source === 'rounds' || source === 'mappools' || source === 'mappool' || source === 'lobbies') need.add('rounds');
    if (source === 'matches' || source === 'match') {
      need.add('matches');
      need.add('rounds');
      need.add('teams');
    }
    if (source === 'teams' || source === 'team' || source === 'players' || source === 'player') need.add('teams');
    if (source === 'team' || source === 'highlights') {
      need.add('matches');
      need.add('rounds');
      need.add('teams');
    }
    if (source === 'staff') need.add('staff');
    if (source === 'mappools' || source === 'mappool') need.add('mappools');
    if (source === 'lobbies') need.add('lobbies');
    if (source === 'standings') need.add('ladder');
  }
  return [...need];
}

const staffRoleRank = (role: string) => {
  const index = (STAFF_APPLY_ROLES as readonly string[]).indexOf(role === 'admin' ? 'co_host' : role);
  return index < 0 ? STAFF_APPLY_ROLES.length : index;
};

/** Staff by their first role (hosts first), so pages of staff keep the groups together. */
export function sortStaff(staff: ReturnType<typeof mapStaff>[]) {
  const rank = (person: ReturnType<typeof mapStaff>) =>
    Math.min(STAFF_APPLY_ROLES.length, ...person.roles.map(staffRoleRank));
  return [...staff].sort((a, b) => rank(a) - rank(b));
}

/** Staff by role, hosts first, as the static staff page grouped them. */
export function mapStaffGroups(staff: ReturnType<typeof mapStaff>[]) {
  const order = STAFF_APPLY_ROLES as readonly string[];
  const groups = new Map<string, ReturnType<typeof mapStaff>[]>();
  for (const person of staff) {
    for (const role of person.roles.length ? person.roles : ['other']) {
      const key = role === 'admin' ? 'co_host' : role;
      groups.set(key, [...(groups.get(key) ?? []), person]);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => staffRoleRank(a) - staffRoleRank(b) || a.localeCompare(b))
    .map(([role, people]) => ({
      role,
      labelKey: order.includes(role) ? `edition.staffRoles.${role}` : 'edition.staffRoleOther',
      label: null,
      people,
    }));
}

type MatchBlock = ReturnType<typeof mapMatch>;

/** Live now, the next six and the last six results (home page). */
export function mapHighlights(matches: MatchBlock[], now: Date = new Date()) {
  const sorted = sortByProximity(matches, (match) => match.scheduledAt?.at, now);
  return {
    live: sorted.filter((match) => match.isLive),
    upcoming: sorted.filter((match) => !match.isLive && !match.isFinished).slice(0, 6),
    recent: sorted.filter((match) => match.isFinished).slice(0, 6),
  };
}

/** Case-insensitive search over the visible names of a list row. */
export function matchesSearch(q: string | undefined, ...names: Array<string | null | undefined>): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase();
  return names.some((name) => name?.toLocaleLowerCase().includes(needle));
}

type MatchScoreRow = { index: number; team_id: number | null; score: number; won: boolean; slot: string | null };

/** Maps played in a match, one row per map, home side first. */
export function mapGames(rows: MatchScoreRow[], homeId: number | null, awayId: number | null) {
  const byIndex = new Map<number, MatchScoreRow[]>();
  for (const row of rows) byIndex.set(row.index, [...(byIndex.get(row.index) ?? []), row]);
  return [...byIndex.entries()].sort(([a], [b]) => a - b).map(([index, list]) => {
    const home = list.find((row) => row.team_id === homeId);
    const away = list.find((row) => row.team_id === awayId);
    return {
      number: index + 1,
      slot: list.find((row) => row.slot)?.slot ?? null,
      aScore: home ? formatNumber(home.score, 'en') : null,
      bScore: away ? formatNumber(away.score, 'en') : null,
      winner: home?.won ? 'a' as const : away?.won ? 'b' as const : null,
    };
  });
}

/** Protects, bans and picks of the match draft, in that order. */
export function mapRundown(match: Row, homeName: string, awayName: string) {
  const draft = readNodeDraft(match.statistics) ?? readNodeDraft(match) ?? readNodeDraft(match.result);
  if (!draft) return [];
  const entries = (kind: 'protect' | 'ban' | 'pick', list: Array<{ side?: unknown; slot?: unknown }>) =>
    list.map((entry) => {
      const side = entry.side === 'blue' ? 'b' as const : 'a' as const;
      return {
        kind,
        labelKey: `edition.rundown${kind.charAt(0).toUpperCase()}${kind.slice(1)}`,
        label: null,
        side,
        team: side === 'a' ? homeName : awayName,
        slot: str(entry.slot),
      };
    });
  return [...entries('protect', draft.protects), ...entries('ban', draft.bans), ...entries('pick', draft.picks)];
}

/* ------------------------------------------------------- competition blocks */

type LadderBoardLike = { divisions?: Array<Row & { teams?: Row[] }> };

/** Ladder board → `[standings]` groups. Single-division editions show only the first one. */
export function mapStandings(board: unknown, ctx: BbxMapContext, multiDivision: boolean) {
  const list = (record(board) as LadderBoardLike).divisions ?? [];
  return (multiDivision ? list : list.slice(0, 1)).map((division) => ({
    division: {
      id: int(division.id) ?? 0,
      name: str(division.name) ?? '',
      slug: str(division.code),
      color: str(division.color),
    },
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

export function isGroupBracket(bracket: Row): boolean {
  const type = String(bracket.type ?? bracket.kind ?? bracket.bracket_type ?? '').toLowerCase();
  return type.includes('group') || String(bracket.name ?? '').toLowerCase().includes('group');
}

/** W/L table of a group stage, from the winners of its nodes. */
export function groupStandings(nodes: Row[], ctx: BbxMapContext) {
  const table = new Map<number, { played: number; wins: number; losses: number }>();
  const entry = (id: number) => {
    const row = table.get(id) ?? { played: 0, wins: 0, losses: 0 };
    table.set(id, row);
    return row;
  };
  for (const node of nodes) {
    const state = record(node.state);
    const home = int(state.home_team_id);
    const away = int(state.away_team_id);
    const winner = int(state.winner_team_id);
    if (home != null) entry(home);
    if (away != null) entry(away);
    if (winner == null || home == null || away == null) continue;
    for (const id of [home, away]) {
      const row = entry(id);
      row.played += 1;
      if (id === winner) row.wins += 1;
      else row.losses += 1;
    }
  }
  return [...table.entries()]
    .sort(([a, x], [b, y]) => y.wins - x.wins || x.losses - y.losses || a - b)
    .map(([id, row], index) => ({
      id,
      rank: index + 1,
      name: str(ctx.teams.get(id)?.name) ?? `#${id}`,
      image: str(ctx.teams.get(id)?.logoUrl),
      href: `${ctx.base}/teams/${id}`,
      ...row,
    }));
}

type BracketsBundleLike = { brackets?: unknown; nodesByBracketId?: Record<string, unknown[]>; matches?: unknown };

/** Brackets of the edition: the list, the selected one laid out in columns and the group tables. */
export function mapBrackets(bundle: BracketsBundleLike, ctx: BbxMapContext, viewUrl: string, selected?: number) {
  const rows = (value: unknown) => (Array.isArray(value) ? value as Row[] : []);
  const all = rows(bundle.brackets);
  const nodesOf = (id: number) => rows(bundle.nodesByBracketId?.[String(id)]);
  const activeId = all.some((b) => int(b.id) === selected) ? selected! : int(all[0]?.id);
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
    .map((bracket) => ({ id: bracket.id, name: bracket.name, rows: groupStandings(nodesOf(bracket.id), ctx) }));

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
  const layout = layoutBracketTree(layoutNodes);
  const side = (teamId: number | null) => ({
    name: teamId == null ? 'TBD' : str(ctx.teams.get(teamId)?.name) ?? `#${teamId}`,
    image: teamId == null ? null : str(ctx.teams.get(teamId)?.logoUrl),
  });
  const rounds = layout.rounds.filter((round) => round.nodes.length).map((round) => ({
    title: round.label,
    nodes: round.nodes.map(({ row }) => {
      const id = int(row.id) ?? 0;
      const state = record(row.state);
      const match = matchByNode.get(id);
      const result = record(match?.result);
      const homeId = int(state.home_team_id) ?? int(match?.home_team_id);
      const awayId = int(state.away_team_id) ?? int(match?.away_team_id);
      const winnerId = int(state.winner_team_id) ?? int(match?.winner_team_id);
      const aScore = int(result.home_score) ?? int(state.home_score);
      const bScore = int(result.away_score) ?? int(state.away_score);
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
        winner: winnerId == null ? null : winnerId === homeId ? 'a' as const : winnerId === awayId ? 'b' as const : null,
        ...statusBlock('match', status),
        isLive: LIVE_STATUSES.has(status),
        isFinished: FINISHED_STATUSES.has(status) || winnerId != null,
        bestOfLabel: bestOfLabel(ctx, int(row.round_id)),
        href: match ? `${ctx.base}/matches/${int(match.id)}` : null,
      };
    }),
  }));
  return {
    brackets: summaries,
    bracket: { ...active, rounds, groupStandings: active.isGroups ? groupStandings(nodes, ctx) : [] },
    groups,
  };
}

type MvpRoundLike = Row & { standings?: Row[] };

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

export type BbxStatsQuery = { round?: number; a?: number; b?: number };

/** Stats view: public rounds only (private rounds are never in a shared context). */
export async function buildStats(
  stats: StatsService,
  editionId: number,
  ctx: BbxMapContext,
  query: BbxStatsQuery,
  divisions: BbxDivision[] = [],
) {
  const divisionName = new Map(divisions.length > 1 ? divisions.map((row) => [row.id, row.name]) : []);
  const viewUrl = `${ctx.base}/stats`;
  const meta = await stats.siteRoundStatsMeta(editionId, false);
  const visible = meta.filter((round) => round.visible);
  const roundId = query.round ?? null;
  const roundUnavailable = roundId != null && !visible.some((round) => round.id === roundId);
  const scope = roundUnavailable ? undefined : roundId ?? undefined;
  const empty = { overview: { teams: 0, players: 0, rounds: 0, matches: 0 }, leaderboard: [], picks: [], mvp: { rounds: [] } };
  const loaded = roundUnavailable || visible.length === 0
    ? empty
    : await Promise.all([
      stats.siteEditionOverview(editionId, false, scope),
      stats.siteEditionLeaderboard(editionId, false, scope),
      stats.siteEditionMappoolPickCounts(editionId, false, scope),
      stats.siteEditionMvp(editionId, false, scope),
    ]).then(([overview, leaderboard, picks, mvp]) => ({ overview, leaderboard, picks, mvp }))
      .catch((error: unknown) => {
        if (error instanceof SiteStatsVisibilityError) return empty;
        throw error;
      });
  const teamRows = (loaded.leaderboard as Row[]).map((row, index) => {
    const id = int(row.team_id) ?? 0;
    return {
      id,
      rank: index + 1,
      name: str(row.name) ?? `#${id}`,
      image: str(ctx.teams.get(id)?.logoUrl),
      href: `${ctx.base}/teams/${id}`,
      wins: int(row.wins) ?? 0,
    };
  });
  const pickRows = loaded.picks as Row[];
  const totalPicks = pickRows.reduce((sum, row) => sum + (int(row.picks) ?? 0), 0);
  const maps = pickRows
    .map((row) => ({
      slot: str(row.slot) ?? `#${int(row.beatmap_id) ?? 0}`,
      picks: int(row.picks) ?? 0,
    }))
    .sort((a, b) => b.picks - a.picks || a.slot.localeCompare(b.slot))
    .map((row) => ({
      ...row,
      pickRateLabel: totalPicks ? `${Math.round((row.picks / totalPicks) * 100)}%` : '0%',
    }));
  const overview = record(loaded.overview);
  const ids = new Set(ctx.teams.keys());
  const a = query.a != null && ids.has(query.a) ? query.a : null;
  const b = query.b != null && ids.has(query.b) && query.b !== a ? query.b : null;
  const h2h = a != null && b != null ? record(await stats.h2h(a, b)) : null;
  const ref = (id: number) => ({
    id,
    name: str(ctx.teams.get(id)?.name) ?? `#${id}`,
    logoUrl: str(ctx.teams.get(id)?.logoUrl),
    href: `${ctx.base}/teams/${id}`,
  });
  return {
    roundId: roundUnavailable ? null : roundId,
    roundUnavailable,
    allRoundsHref: viewUrl,
    rounds: visible.map((round) => ({
      id: round.id,
      name: [round.name, divisionName.get(round.divisionId ?? -1)].filter(Boolean).join(' · '),
      href: `${viewUrl}?round=${round.id}`,
      active: round.id === roundId,
    })),
    overview: {
      teams: int(overview.teams) ?? 0,
      players: int(overview.players) ?? 0,
      rounds: int(overview.rounds) ?? 0,
      matches: int(overview.matches) ?? 0,
    },
    teams: teamRows,
    winsChart: teamRows.slice(0, 10).map((row) => ({ label: row.name, value: row.wins })),
    maps,
    picksChart: maps.slice(0, 16).map((row) => ({ label: row.slot, value: row.picks })),
    mvp: mapMvpRounds(((record(loaded.mvp).rounds ?? []) as MvpRoundLike[]), ctx),
    compare: {
      options: [...ctx.teams.values()]
        .map((team) => ({ value: String(team.id), label: str(team.name) ?? `#${String(team.id)}` }))
        .sort((x, y) => x.label.localeCompare(y.label)),
      a,
      b,
      result: h2h && a != null && b != null
        ? {
          a: ref(a),
          b: ref(b),
          aWins: int(h2h.teamAWins) ?? 0,
          bWins: int(h2h.teamBWins) ?? 0,
          draws: int(h2h.draws) ?? 0,
          matches: int(h2h.matches) ?? 0,
        }
        : null,
    },
  };
}

/** What the registration page offers, from the edition settings and dates. */
export function buildRegistration(edition: Row, now: Date) {
  const teamSize = editionTeamSize(edition) ?? 1;
  const roster = Math.max(teamSize, editionTeamRoster(edition) ?? teamSize);
  return {
    open: isRegistrationOpen(edition, now.getTime()),
    staffOpen: isStaffRegistrationOpen(edition, now.getTime()),
    individual: isIndividualEdition(edition),
    playersForm: editionTeamFormation(edition) === 'players',
    teamSize,
    roster,
    memberMin: Math.max(0, teamSize - 1),
    memberMax: Math.max(0, roster - 1),
    // Nobody applies for host: the API refuses it.
    staffRoles: STAFF_APPLY_ROLES.filter((value) => value !== 'host').map((value) => ({ value, label: humanizeOptionValue(value) })),
  };
}

/* ------------------------------------------------------------ data loading */

export type BbxContextDeps = SiteBundleDeps & { frontendUrl: string; stats: StatsService };

function editionLivePace(edition: Row): boolean {
  return record(record(edition.settings).structure).pace === 'live';
}

function editionBlock(edition: Row, tournament: Row, base: string, lng: BbxLng) {
  const media = resolveEditionBrandMedia({ status: edition.status, editionSettings: edition.settings, tournament });
  const color = resolveEditionBrandColor({ status: edition.status, editionSettings: edition.settings, tournament });
  return {
    id: int(edition.id) ?? 0,
    name: str(edition.name) ?? '',
    shortName: str(edition.shortName),
    description: str(edition.description),
    ...statusBlock('edition', str(edition.status) ?? 'draft'),
    gamemode: str(edition.gamemode),
    teamSize: int(edition.teamSize),
    livePace: editionLivePace(edition),
    registrationOpensAt: formatWhen(edition.registrationOpensAt, lng),
    registrationClosesAt: formatWhen(edition.registrationClosesAt, lng),
    startsAt: formatWhen(edition.startsAt, lng),
    endsAt: formatWhen(edition.endsAt, lng),
    bannerUrl: media.banner ?? media.cover,
    logoUrl: media.icon,
    color: typeof color === 'string' ? color : null,
    href: base,
  };
}

function tournamentBlock(tournament: Row, frontendUrl: string, lng: BbxLng) {
  const id = int(tournament.id) ?? 0;
  return {
    id,
    name: str(tournament.name) ?? '',
    shortName: str(tournament.shortName),
    logoUrl: str(tournament.logoUrl),
    href: `${frontendUrl.replace(/\/+$/, '')}/${lng}/tournaments/${id}`,
  };
}

/**
 * Edition context for a `.bbx` view. Drafts are never served (`getEditionViewer` hides them)
 * unless `drafts` is set (staff preview, never cached).
 * The `me` block is added by the controller, outside the shared cache.
 */
export async function buildBbxEditionContext(
  deps: BbxContextDeps,
  editionId: number,
  query: BbxEditionContextQuery,
  now: Date = new Date(),
  drafts = false,
): Promise<BbxEditionContext> {
  const { view, lng } = query;
  const manifest = BBX_EDITION_VIEWS[view];
  const viewer = await getEditionViewer(new DrizzleEditionRepository(deps.dbRead, deps.dbWrite), editionId, {
    includeDrafts: drafts,
    canViewDrafts: drafts,
  }) as Row & { tournament: Row };
  const tournament = viewer.tournament;
  const tournamentId = int(tournament.id) ?? 0;
  const base = editionBaseUrl(deps.frontendUrl, lng, tournamentId, editionId);

  const bundleSources = bundleSourcesFor(manifest.sources);
  const wantsPlayers = manifest.sources.some((s) => s === 'players' || s === 'player' || s === 'team');
  const sources = new Set(manifest.sources);
  const modules = resolveEditionModules(viewer);
  const wantsStats = sources.has('stats') && (view === 'stats' || modules.stats !== false);
  const [bundle, playerRows, divisionRows, pages, bracketsBundle] = await Promise.all([
    bundleSources.length
      ? buildSiteBundle(deps, editionId, { sourcesRaw: bundleSources.join(',') })
      : Promise.resolve(null),
    wantsPlayers ? listSitePlayers(deps.dbRead, editionId) : Promise.resolve([]),
    deps.dbRead.select({ id: divisions.id, name: divisions.name, slug: divisions.slug, color: divisions.color })
      .from(divisions).where(eq(divisions.edition_id, editionId)).orderBy(asc(divisions.id)),
    listSitePages(new DrizzleSitePageRepository(deps.dbRead, deps.dbWrite), { tournamentId, editionId }, { publishedOnly: true }),
    sources.has('brackets') ? buildSiteBracketsBundle(deps, editionId) : Promise.resolve(null),
  ]);

  const rows = (value: unknown) => (Array.isArray(value) ? value as Row[] : []);
  const byId = (list: Row[]) => new Map(list.map((row) => [Number(row.id), row]));
  const teamRows = rows(bundle?.teams).length ? rows(bundle?.teams) : rows(bracketsBundle?.teams);
  const roundRows = rows(bundle?.rounds).length ? rows(bundle?.rounds) : rows(bracketsBundle?.rounds);
  const ctx: BbxMapContext = {
    lng,
    base,
    teams: byId(teamRows),
    rounds: byId(roundRows),
    editionStatus: str(viewer.status) ?? 'draft',
    now,
    editionSettings: viewer.settings,
    mappools: rows(bundle?.mappools),
  };

  const activeKey = view.endsWith('_detail') ? view.replace(/_detail$/, 's').replace('matchs', 'matches') : view;
  const nav = [
    ...enabledEditionSections(modules, pages).map((section) => ({
      key: section.key,
      labelKey: section.labelKey as string,
      label: null,
      href: section.segment ? `${base}/${section.segment}` : base,
      active: section.key === activeKey,
    })),
    ...pages.filter((page) => !page.viewKey && page.published).map((page) => ({
      key: `page:${page.slug}`,
      labelKey: null,
      label: page.title,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      active: false,
    })),
  ];

  const context: BbxEditionContext = {
    contextVersion: BBX_CONTEXT_VERSION,
    view,
    lng,
    generatedAt: now.toISOString(),
    tournament: tournamentBlock(tournament, deps.frontendUrl, lng),
    edition: editionBlock(viewer, tournament, base, lng),
    divisions: divisionRows.map((row) => ({ id: row.id, name: row.name, slug: row.slug ?? null, color: row.color ?? null })),
    nav,
  };

  const lists: Partial<Record<BbxSource, unknown[]>> = {};
  const rounds = rows(bundle?.rounds).map((row) => mapRound(row, ctx));
  const roundsByProximity = sortByProximity(
    rounds,
    (round) => (round.isFinished ? round.endsAt ?? round.startsAt : round.startsAt)?.at,
    now,
  );
  // In the other views rounds are only a lookup list: they keep the order of play.
  if (sources.has('rounds')) lists.rounds = view === 'rounds' ? roundsByProximity : rounds;
  const q = query.q;
  const visibleMatches = () => sortByProximity(
    rows(bundle?.matches)
      .filter((row) => !readMatchMeta(row.result).hidden)
      .map((row) => mapMatch(row, ctx)),
    (match) => match.scheduledAt?.at,
    now,
  );
  if (sources.has('matches')) {
    lists.matches = visibleMatches()
      .filter((match) => matchesSearch(q, match.home?.name, match.away?.name, match.roundName));
  }
  if (sources.has('highlights')) context.highlights = mapHighlights(visibleMatches(), now);
  if (sources.has('teams')) {
    lists.teams = rows(bundle?.teams).map((row) => mapTeam(row, ctx)).filter((team) => matchesSearch(q, team.name));
  }
  if (sources.has('players')) {
    const all = (playerRows as Row[]).map((row) => mapPlayer(row, ctx));
    lists.players = (manifest.freeAgentsOnly ? all.filter((player) => player.team == null) : all)
      .filter((player) => matchesSearch(q, player.username));
  }
  if (sources.has('staff')) {
    lists.staff = sortStaff(rows(bundle?.staff).map(mapStaff))
      .filter((person) => matchesSearch(q, person.username, ...person.roles));
  }
  if (sources.has('mappools')) {
    // Pools follow their rounds: the one being played first; pools without a round last.
    const position = new Map(roundsByProximity.map((round, index) => [round.id, index]));
    const rank = (roundId: number | null) => (roundId == null ? undefined : position.get(roundId)) ?? position.size;
    lists.mappools = rows(bundle?.mappools)
      .map((row) => mapMappool(row, ctx))
      .filter((pool) => matchesSearch(q, pool.name, pool.roundName, ...pool.beatmaps.flatMap((map) => [map.title, map.artist])))
      .sort((a, b) => rank(a.roundId) - rank(b.roundId));
  }
  if (sources.has('lobbies')) {
    lists.lobbies = sortByProximity(
      rows(bundle?.lobbies).map((row) => mapLobby(row, ctx)),
      (lobby) => lobby.scheduledAt?.at,
      now,
    ).filter((lobby) => matchesSearch(q, lobby.name, lobby.roundName, ...lobby.participants));
  }
  if (manifest.params?.includes('q')) context.query = { q: q ?? null };
  if (sources.has('standings')) context.standings = mapStandings(bundle?.ladderBoard, ctx, modules.multiDivision === true);
  if (bracketsBundle) {
    const segment = VIEW_SEGMENTS[view];
    Object.assign(context, mapBrackets(bracketsBundle, ctx, segment ? `${base}/${segment}` : base, query.bracket));
  }
  if (wantsStats) {
    if (!ctx.teams.size) ctx.teams = byId(await deps.roster.listTeamsByEdition(editionId) as Row[]);
    const stats = await buildStats(deps.stats, editionId, ctx, query, context.divisions);
    // The home page shows the MVPs of the latest round only.
    context.stats = view === 'home'
      ? { ...stats, mvp: stats.mvp.slice(-1).map((round) => ({ ...round, rows: round.rows.slice(0, 5) })) }
      : stats;
  }
  if (sources.has('registration')) context.registration = buildRegistration(viewer, now);

  if (manifest.paginated && lists[manifest.paginated]) {
    const segment = VIEW_SEGMENTS[view];
    const viewUrl = segment ? `${base}/${segment}` : base;
    const params = manifest.params ?? [];
    // Parameters the view does not take are ignored (`?status=` on teams…).
    const taken = Object.fromEntries(
      Object.entries(listParams(query)).filter(([name]) => (params as string[]).includes(name)),
    ) as Pick<BbxEditionContextQuery, 'q' | 'status' | 'round' | 'division' | 'limit'>;
    context.filters = buildFilters(params, taken, viewUrl, { rounds, divisions: context.divisions });
    const { items, pagination } = paginate(
      filterRows(lists[manifest.paginated] as object[], taken), query.page, viewUrl, taken, taken.limit,
    );
    lists[manifest.paginated] = items;
    context.pagination = pagination;
  }
  Object.assign(context, lists);
  if (sources.has('staff')) context.staffGroups = mapStaffGroups(lists.staff as ReturnType<typeof mapStaff>[]);

  if (manifest.entity) {
    const id = query.id;
    if (manifest.entity === 'match') {
      const row = rows(bundle?.matches).find((m) => Number(m.id) === id && !readMatchMeta(m.result).hidden);
      if (!row) context.match = null;
      else {
        const match = mapMatch(row, ctx);
        const scores = await deps.dbRead.select({
          index: matchScores.index,
          team_id: matchScores.team_id,
          score: matchScores.score,
          won: matchScores.won,
          slot: beatmaps.slot,
        }).from(matchScores)
          .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
          .where(eq(matchScores.match_id, match.id));
        context.match = {
          ...match,
          games: mapGames(scores, match.home?.id ?? null, match.away?.id ?? null),
          rundown: mapRundown(row, match.home?.name ?? 'TBD', match.away?.name ?? 'TBD'),
        };
      }
    } else if (manifest.entity === 'team') {
      const row = id == null ? undefined : ctx.teams.get(id);
      context.team = row
        ? {
          ...mapTeam(row, ctx),
          players: (playerRows as Row[]).filter((p) => int(p.team_id) === id).map((p) => mapPlayer(p, ctx)),
        }
        : null;
      const { items, pagination } = paginate(
        row ? visibleMatches().filter((match) => match.home?.id === id || match.away?.id === id) : [],
        query.page,
        `${base}/teams/${id}`,
      );
      context.teamMatches = items;
      context.pagination = pagination;
    } else if (manifest.entity === 'player') {
      const row = (playerRows as Row[]).find((p) => Number(p.id) === id);
      context.player = row ? mapPlayer(row, ctx) : null;
    } else {
      const row = rows(bundle?.mappools).find((m) => Number(m.id) === id);
      const pool = row ? mapMappool(row, ctx) : null;
      const { items, pagination } = paginate(pool?.beatmaps ?? [], query.page, `${base}/mappools/${id}`);
      context.mappool = pool ? { ...pool, beatmaps: items } : null;
      context.pagination = pagination;
    }
  }
  return context;
}

/* ------------------------------------------------------------------- me */

type ScreeningView = {
  status?: unknown;
  appealable?: unknown;
  appealStatus?: unknown;
  canAppeal?: unknown;
  appealsOpen?: unknown;
  messages?: Array<{ authorRole?: unknown; message?: unknown; createdAt?: unknown; attachments?: Array<{ name?: unknown; url?: unknown }> }>;
};

export type BbxMeDeps = {
  dbRead: Database;
  roster: Pick<RosterService, 'getMeInEdition'>;
  appeals?: { getMine(editionId: number, userId: number): Promise<unknown> };
};

/** Site catalog key explaining why no appeal can be sent, as the static screening page did. */
export function screeningClosedKey(screening: { canAppeal: boolean; appealable: boolean; appealsOpen: boolean; appealStatus: string | null }) {
  if (screening.canAppeal) return null;
  if (screening.appealStatus === 'accepted') return 'screening.accepted';
  if (screening.appealable && !screening.appealsOpen && screening.appealStatus !== 'denied') return 'screening.appealsClosed';
  if (screening.appealStatus) return 'screening.closed';
  return 'screening.notAppealable';
}

export function mapScreening(raw: unknown, lng: BbxLng) {
  if (!raw || typeof raw !== 'object') return null;
  const view = raw as ScreeningView;
  const status = str(view.status) ?? 'pending';
  const appealStatus = str(view.appealStatus);
  const flags = {
    canAppeal: view.canAppeal === true,
    appealable: view.appealable === true,
    appealsOpen: view.appealsOpen !== false,
    appealStatus,
  };
  return {
    ...statusBlock('screening', status),
    appealStatusTone: statusBadgeType('screening', appealStatus),
    appealStatusLabelKey: statusLabelKey('screening', appealStatus),
    appealStatusLabel: appealStatus && !statusLabelKey('screening', appealStatus) ? humanizeOptionValue(appealStatus) : null,
    ...flags,
    closedLabelKey: screeningClosedKey(flags),
    closedLabel: null,
    messages: (view.messages ?? []).map((message) => ({
      fromStaff: message.authorRole !== 'player',
      body: str(message.message) ?? '',
      at: formatWhen(message.createdAt, lng),
      attachments: (message.attachments ?? [])
        .map((file) => ({ name: str(file.name) ?? '', url: str(file.url) ?? '' }))
        .filter((file) => file.url),
    })),
  };
}

/**
 * The signed-in user's relation to the edition (`me`): player, team with its roster and,
 * on the screening view, their screening. Never cached and never with client tokens.
 */
export async function buildBbxMe(
  deps: BbxMeDeps,
  editionId: number,
  userId: number,
  options: { lng: BbxLng; base: string; screening: boolean },
): Promise<BbxMe | null> {
  const [[user], mine, screening] = await Promise.all([
    deps.dbRead.select({ username: users.username, avatarUrl: users.avatarUrl, discordId: users.discordId })
      .from(users).where(eq(users.id, userId)).limit(1),
    deps.roster.getMeInEdition(editionId, userId),
    options.screening && deps.appeals ? deps.appeals.getMine(editionId, userId) : Promise.resolve(undefined),
  ]);
  if (!user) return null;
  const player = mine.player as Row | null;
  const team = mine.team as Row | null;
  const teamId = int(team?.id);
  const ctx: BbxMapContext = {
    lng: options.lng,
    base: options.base,
    teams: new Map(team && teamId != null ? [[teamId, team]] : []),
    rounds: new Map(),
  };
  const roster = teamId == null
    ? []
    : (await listSitePlayers(deps.dbRead, editionId) as Row[]).filter((row) => int(row.team_id) === teamId);
  const playerStatus = str(player?.status) ?? 'registered';
  return {
    userId,
    username: user.username,
    avatarUrl: user.avatarUrl ?? null,
    discordLinked: Boolean(user.discordId),
    playerId: int(player?.id),
    teamId,
    isPlayer: Boolean(player),
    isCaptain: mine.isCaptain === true,
    isEditor: mine.isEditor === true,
    player: player ? { id: int(player.id) ?? 0, ...statusBlock('player', playerStatus) } : null,
    team: team ? { ...mapTeam(team, ctx), players: roster.map((row) => mapPlayer(row, ctx)) } : null,
    ...(options.screening ? { screening: mapScreening(screening, options.lng) } : {}),
  };
}

/** Tournament hub context (`home`): tournament block + its public editions. */
export async function buildBbxTournamentContext(
  deps: BbxContextDeps,
  tournamentId: number,
  lng: BbxLng,
  now: Date = new Date(),
): Promise<BbxTournamentContext> {
  const repo = new DrizzleEditionRepository(deps.dbRead, deps.dbWrite);
  const list = await listVisibleEditionsByTournament(repo, tournamentId, {
    includeDrafts: false,
    canViewDrafts: false,
  }) as Row[];
  const [tournament] = await deps.dbRead.select().from(tournaments)
    .where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) throw DomainError.notFound('Tournament not found');
  return {
    contextVersion: BBX_CONTEXT_VERSION,
    view: 'home',
    lng,
    generatedAt: now.toISOString(),
    tournament: { ...tournamentBlock(tournament as Row, deps.frontendUrl, lng), description: str(tournament.description) },
    editions: list.map((edition) =>
      editionBlock(edition, tournament as Row, editionBaseUrl(deps.frontendUrl, lng, tournamentId, Number(edition.id)), lng)),
  };
}
