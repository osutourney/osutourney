import {
  BBX_CONTEXT_VERSION,
  BBX_EDITION_VIEWS,
  STAFF_APPLY_ROLES,
  beatmapPreviewUrl,
  beatmapSlotSortKey,
  describeFormat,
  editionTeamFormation,
  editionTeamRoster,
  editionTeamSize,
  enabledEditionSections,
  formatBeatmapDuration,
  formatBestOfForRound,
  formatInputFromDivision,
  humanizeOptionValue,
  isGroupBracket,
  isIndividualEdition,
  isRegistrationOpen,
  isStaffRegistrationOpen,
  layoutBracketTree,
  layoutMatchdays,
  mpCommandsForBeatmap,
  readMatchMeta,
  readNodeDraft,
  readRosterRules,
  refereeRulesFacts,
  rosterMin,
  tierLimitsLabel,
  type RosterMetric,
  type RosterTier,
  summarizeFormat,
  resolveEditionBrandColor,
  resolveEditionBrandMedia,
  resolveEditionModules,
  resolveSlotColor,
  withDefaultSlotColors,
  resolveSlotSources,
  slotPrefixOf,
  sortBySlot,
  statusBadgeType,
  statusLabelKey,
  type BbxDivision,
  type BbxEditionContext,
  type BbxEditionContextQuery,
  type BbxLine,
  type BbxLng,
  type BbxMe,
  type BbxSource,
  type BbxTournamentContext,
  type BracketLayoutNode,
  type FormatLine,
  type GroupTable,
  type SiteBundleSource,
  gamemodeIndex,
  playedBeatmapStats,
  readTournamentLanguage,
} from '@osutourney/contracts';
import { deriveRoundStatus } from '@osutourney/competition';
import { beatmaps, divisions, mappools, matchScores, tournaments, users, type Database } from '@osutourney/database';
import {
  DrizzleEditionRepository,
  DrizzleSitePageRepository,
  getEditionViewer,
  listSitePages,
  listVisibleEditionsByTournament,
} from '@osutourney/edition';
import { hasPublicDraft, listSitePlayers, type RosterService } from '@osutourney/roster';
import { DomainError } from '@osutourney/domain-kit';
import { SiteStatsVisibilityError, type StatsService } from '@osutourney/stats';
import { asc, eq, sql } from 'drizzle-orm';
import { buildSiteBracketsBundle } from '../competition/build-site-brackets-bundle.js';
import {
  buildFilters, filterRows, groupLobbies, groupMatches, listParams, paginate, sortByProximity, type ListQuery,
} from './bbx-lists.js';
import { buildSiteBundle, type SiteBundleDeps } from './build-site-bundle.js';

/* ------------------------------------------------------------ pure formatting */

type Row = Record<string, unknown>;
type When = { at: string; label: string; dayLabel: string; timeLabel: string; zonedLabel: string } | null;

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

/** The tournament's time zone, else the edition's, else UTC; one the runtime does not know is UTC. */
export function contextTimeZone(tournamentSettings: unknown, editionSettings?: unknown): string {
  const zone = str(record(tournamentSettings).timezone) ?? str(record(editionSettings).timezone) ?? 'UTC';
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch (error) {
    if (error instanceof RangeError) return 'UTC';
    throw error;
  }
}

/**
 * ISO + "21 dic 2026, 18:00 UTC" in `lng`, plus the day and time on the tournament's calendar.
 * Templates never format dates themselves.
 */
export function formatWhen(value: unknown, lng: BbxLng, timeZone = 'UTC'): When {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const label = new Intl.DateTimeFormat(lng, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
    .format(date);
  const zoned = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lng, { ...options, timeZone }).format(date);
  return {
    at: date.toISOString(),
    label: `${label} UTC`,
    dayLabel: zoned({ dateStyle: 'full' }),
    timeLabel: zoned({ timeStyle: 'short' }),
    zonedLabel: zoned({
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }),
  };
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
  /** IANA zone of the tournament's calendar; UTC when missing. */
  timeZone?: string;
  /** Slot colors of the edition, by prefix. */
  slotColors?: Record<string, string>;
  /** Published mappools, to link each round to its pool. */
  mappools?: Row[];
};

const whenOf = (value: unknown, ctx: BbxMapContext) => formatWhen(value, ctx.lng, ctx.timeZone);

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
  return {
    id,
    name: str(pool.name) ?? `#${id}`,
    href: `${ctx.base}/mappools/${id}`,
    slotCounts: slotCounts(listOf(pool.beatmaps), ctx.slotColors),
  };
}

const listOf = (value: unknown): Row[] => (Array.isArray(value) ? value as Row[] : []);

/** Maps of a pool per slot kind, in slot order. */
export function slotCounts(maps: Row[], colors?: Record<string, string>) {
  const counts = new Map<string, number>();
  for (const map of maps) {
    const slot = str(map.slot);
    if (!slot) continue;
    const prefix = slotPrefixOf(slot);
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([prefix, count]) => ({ prefix, count, color: resolveSlotColor(prefix, colors) }))
    .sort((a, b) => beatmapSlotSortKey(a.prefix) - beatmapSlotSortKey(b.prefix));
}

/** Slot colors of an edition: the defaults with those chosen in its settings on top. */
function editionSlotColors(settings: unknown): Record<string, string> {
  const own = record(record(settings).slotColors ?? record(record(settings).appearance).slotColors);
  const valid = Object.entries(own).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && /^#[0-9a-f]{6}$/i.test(entry[1]));
  return withDefaultSlotColors(Object.fromEntries(valid));
}

/** Formats with a text in the catalog (`edition.roundFormats.<format>`). */
const ROUND_FORMATS = new Set(['team_match', 'qualifier', 'play_all']);

function roundFormat(settings: unknown) {
  const format = str(record(settings).format);
  if (!format) return { formatLabelKey: null, formatLabel: null };
  return ROUND_FORMATS.has(format)
    ? { formatLabelKey: `edition.roundFormats.${format}`, formatLabel: null }
    : { formatLabelKey: null, formatLabel: humanizeOptionValue(format) };
}

function bestOfLabel(ctx: BbxMapContext, roundId: number | null): string | null {
  const round = roundId == null ? undefined : ctx.rounds.get(roundId);
  if (!round && ctx.editionSettings == null) return null;
  const label = str(formatBestOfForRound(round?.settings, ctx.editionSettings));
  // The shared helper writes "—" when no best-of is configured; here that is no label.
  return label === '—' ? null : label;
}

/** "BO9" → "9". */
const bestOfValue = (label: string | null) => label?.replace(/^BO\s*/i, '') ?? null;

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
    startsAt: whenOf(row.startsAt, ctx),
    endsAt: whenOf(row.endsAt, ctx),
    bestOfLabel: bestOfLabel(ctx, id),
    bestOfValue: bestOfValue(bestOfLabel(ctx, id)),
    ...roundFormat(row.settings),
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
  const bestOf = int(row.bestOf) != null ? `BO${int(row.bestOf)}` : bestOfLabel(ctx, roundId);
  const side = (teamId: number | null, score: number | null) => {
    const ref = teamRef(ctx, teamId);
    if (!ref || teamId == null) return null;
    const countries = strings(ctx.teams.get(teamId)?.countries);
    const countryCode = countries.length === 1 ? countries[0]! : null;
    return { ...ref, score, isWinner: winnerId != null && winnerId === teamId, countryCode, flagUrl: flagUrl(countryCode) };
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
    bestOfLabel: bestOf,
    bestOfValue: bestOfValue(bestOf),
    eventLabel: readMatchMeta(row.result).eventLabel ?? null,
    scheduledAt: whenOf(row.scheduledAt, ctx),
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
    bwsLabel: formatRank(int(row.bws), ctx.lng),
    tier: str(row.tier),
    ...statusBlock('player', status),
    isReserve: row.isReserve === true,
    isCaptain: teamId != null && int(row.user_id) != null && int(ctx.teams.get(teamId)?.captain_id) === int(row.user_id),
    divisionId: int(row.division_id) ?? (teamId == null ? null : int(ctx.teams.get(teamId)?.division_id)),
    team: teamRef(ctx, teamId),
    href: `${ctx.base}/players/${id}`,
  };
}

/** A team with its roster: active players first, then reserves, each by rank. */
export function mapTeamWithPlayers(row: Row, players: Row[], ctx: BbxMapContext) {
  const id = int(row.id);
  const roster = players
    .filter((player) => id != null && int(player.team_id) === id)
    .map((player) => mapPlayer(player, ctx))
    .sort((a, b) => Number(a.isReserve) - Number(b.isReserve) || (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));
  return { ...mapTeam(row, ctx), playerCount: roster.length, players: roster };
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

export function mapBeatmap(row: Row, slotColors?: Record<string, string>) {
  const osuId = str(row.osuBeatmapId) ?? (int(row.osuBeatmapId) != null ? String(row.osuBeatmapId) : null);
  const meta = record(row.metadata);
  const mods = strings(row.mods);
  // The rating with the slot's mods wins over the base one.
  const stars = num(row.starRatingMods) ?? num(row.starRating);
  const slot = str(row.slot) ?? '';
  const text = (...keys: string[]) => {
    const value = keys.map((key) => meta[key]).find((item) => item != null && item !== '');
    return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
  };
  const played = playedBeatmapStats(meta, slot, row.mods, row.gamemode);
  const statText = (value: number | string | null) => (value == null ? null : String(value));
  const comment = str(meta.comment);
  return {
    id: int(row.id) ?? 0,
    osuBeatmapId: osuId,
    slot,
    slotColor: resolveSlotColor(slot, slotColors),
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
    bpm: statText(played.bpm),
    lengthLabel: played.duration ? formatBeatmapDuration(played.duration) : null,
    maxCombo: text('maxCombo', 'max_combo'),
    keys: statText(played.keys),
    cs: statText(played.cs),
    ar: statText(played.ar),
    od: statText(played.od),
    hp: statText(played.hp),
    pooler: str(record(row.pooler).name),
    comment,
    previewUrl: beatmapPreviewUrl(text('songUrl', 'song_url'), text('beatmapSetId', 'beatmapset_id', 'setId')) ?? null,
    mpCommands: mpCommandsForBeatmap(osuId, slot, { slotMods: mods, mode: gamemodeIndex(row.gamemode) }) || null,
  };
}

export function mapMappool(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const roundId = int(row.round_id);
  const maps = sortBySlot(listOf(row.beatmaps), (map) => str(map.slot) ?? '');
  const beatmaps = maps.map((map) => mapBeatmap(map, ctx.slotColors));
  const stars = beatmaps.map((map) => map.starRating).filter((value): value is number => value != null);
  const rules = record(row.rules);
  const meta = record(row.metadata);
  const mappackUrl = str(rules.mappackUrl) ?? str(meta.mappackUrl) ?? str(row.mappackUrl);
  return {
    id,
    name: str(row.name) ?? `#${id}`,
    roundId,
    roundName: roundId == null ? null : str(ctx.rounds.get(roundId)?.name),
    beatmaps,
    beatmapCount: beatmaps.length,
    starRangeLabel: stars.length ? `${Math.min(...stars).toFixed(2)} – ${Math.max(...stars).toFixed(2)}` : null,
    slotCounts: slotCounts(maps, ctx.slotColors),
    coverUrl: str(rules.coverUrl) ?? str(row.coverUrl)
      ?? (beatmaps.find((map) => map.slot.toUpperCase().startsWith('TB')) ?? beatmaps[0])?.coverUrl ?? null,
    mappackUrl: mappackUrl && /^https?:\/\//i.test(mappackUrl) ? mappackUrl : null,
    mpCommands: beatmaps.map((map) => map.mpCommands).filter(Boolean).join('\n') || null,
    poolers: listOf(row.poolers).map((person) => ({
      name: str(person.name) ?? '', avatarUrl: str(person.avatarUrl), role: null,
    })).filter((person) => person.name),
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
    scheduledAt: whenOf(row.scheduledAt, ctx),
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
    if (source === 'team' || source === 'player' || source === 'highlights') {
      need.add('matches');
      need.add('rounds');
      need.add('teams');
    }
    if (source === 'staff') need.add('staff');
    if (source === 'mappools' || source === 'mappool') need.add('mappools');
    if (source === 'lobbies') need.add('lobbies');
    if (source === 'standings') need.add('ladder');
    if (source === 'format') {
      need.add('rounds');
      need.add('mappools');
    }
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
  const roleKey = (role: string) => (role === 'admin' ? 'co_host' : role);
  const labelKey = (role: string) => (order.includes(role) ? `edition.staffRoles.${role}` : 'edition.staffRoleOther');
  const groups = new Map<string, ReturnType<typeof mapStaff>[]>();
  for (const person of staff) {
    for (const role of person.roles.length ? person.roles : ['other']) {
      const key = roleKey(role);
      groups.set(key, [...(groups.get(key) ?? []), person]);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => staffRoleRank(a) - staffRoleRank(b) || a.localeCompare(b))
    .map(([role, people]) => ({
      role,
      labelKey: labelKey(role),
      label: null,
      people: people.map((person) => ({
        ...person,
        otherRoles: [...new Set(person.roles.map(roleKey))]
          .filter((other) => other !== role)
          .map((other) => ({ role: other, labelKey: labelKey(other), label: null })),
      })),
    }));
}

type MatchBlock = ReturnType<typeof mapMatch>;

/** Live now, the next six and the last six results (home page). */
export function mapHighlights(matches: MatchBlock[], now: Date = new Date(), teams = 0) {
  const sorted = sortByProximity(matches, (match) => match.scheduledAt?.at, now);
  return {
    live: sorted.filter((match) => match.isLive),
    upcoming: sorted.filter((match) => !match.isLive && !match.isFinished).slice(0, 6),
    recent: sorted.filter((match) => match.isFinished).slice(0, 6),
    counts: { teams, matches: matches.length },
  };
}

/** Case-insensitive search over the visible names of a list row. */
export function matchesSearch(q: string | undefined, ...names: Array<string | null | undefined>): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase();
  return names.some((name) => name?.toLocaleLowerCase().includes(needle));
}

type MatchScoreRow = {
  index: number; team_id: number | null; score: number; won: boolean; slot: string | null; metadata?: unknown;
};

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
      aScore: home ? formatNumber(home.score, 'en') : null,
      bScore: away ? formatNumber(away.score, 'en') : null,
      winner: home?.won ? 'a' as const : away?.won ? 'b' as const : null,
    };
  });
}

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
    const winner = winnerId != null && winnerId === homeId ? 'a' as const
      : winnerId != null && winnerId === awayId ? 'b' as const
        : phaseSide === 'red' ? 'a' as const : phaseSide === 'blue' ? 'b' as const : null;
    const meta = record(rows[0]?.metadata);
    return {
      winner,
      winnerTeam: winner === 'a' ? homeName : winner === 'b' ? awayName : null,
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
    const side = lower && upper ? 'final' : lower || (dropped && !upper) ? 'lower' : feeders.includes('final') ? 'final' : 'upper';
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
          title: round.label,
          side: name,
          nodes: round.nodes.filter((node) => sides.get(node.id) === name),
        }))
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
        winner: winnerId == null ? null : winnerId === homeId ? 'a' as const : winnerId === awayId ? 'b' as const : null,
        ...statusBlock('match', status),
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
      slotColor: resolveSlotColor(row.slot, ctx.slotColors),
      pickRateLabel: totalPicks ? `${Math.round((row.picks / totalPicks) * 100)}%` : '0%',
    }));
  const overview = record(loaded.overview);
  const ids = new Set(ctx.teams.keys());
  const a = query.a != null && ids.has(query.a) ? query.a : null;
  const b = query.b != null && ids.has(query.b) && query.b !== a ? query.b : null;
  const h2h = a != null && b != null ? record(await stats.siteH2h(a, b)) : null;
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
    roundOptions: visible.map((round) => ({
      value: String(round.id),
      label: [round.name, divisionName.get(round.divisionId ?? -1)].filter(Boolean).join(' · '),
    })),
    overview: {
      teams: int(overview.teams) ?? 0,
      players: int(overview.players) ?? 0,
      rounds: int(overview.rounds) ?? 0,
      matches: int(overview.matches) ?? 0,
    },
    teams: teamRows,
    players: mapStatsPlayers((record(loaded.mvp).rounds ?? []) as MvpRoundLike[], ctx),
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
  const min = editionRosterMin(edition);
  return {
    open: isRegistrationOpen(edition, now.getTime()),
    staffOpen: isStaffRegistrationOpen(edition, now.getTime()),
    individual: isIndividualEdition(edition),
    playersForm: editionTeamFormation(edition) === 'players',
    teamSize,
    roster,
    memberMin: min - 1,
    memberMax: Math.max(0, roster - 1),
    // Nobody applies for host: the API refuses it.
    staffRoles: STAFF_APPLY_ROLES.filter((value) => value !== 'host').map((value) => ({ value, label: humanizeOptionValue(value) })),
    requirements: mapRequirements(edition),
  };
}

/* ------------------------------------------------------------------ format */

const bbxLine = ({ key, vars }: FormatLine): BbxLine => ({ labelKey: key, labelVars: vars ?? {}, label: null });

/** Fewest players a team of the edition needs. */
export function editionRosterMin(edition: Row): number {
  const teamSize = editionTeamSize(edition) ?? 1;
  return rosterMin({
    teamSize,
    teamRoster: Math.max(teamSize, editionTeamRoster(edition) ?? teamSize),
    teamRosterMin: int(edition.teamRosterMin),
  });
}

/** "#10,000 – #49,999", "#50,000+", "≤ #9,999", or null for a tier without limits. */
function tierRange({ from, to }: Pick<RosterTier, 'from' | 'to'>, metric: RosterMetric): string | null {
  const value = (n: number) => (metric === 'rating' ? String(n) : `#${n.toLocaleString('en-US')}`);
  if (from != null && to != null) return `${value(from)} – ${value(to)}`;
  if (from != null) return `${value(from)}+`;
  return to == null ? null : `≤ ${value(to)}`;
}

/** Who can play, from the edition: only what it limits. */
export function mapRequirements(edition: Row): BbxLine[] {
  const eligibility = record(record(edition.settings).eligibility);
  const key = 'edition.formatGuide.requirements';
  const size = editionTeamSize(edition) ?? 1;
  const roster = Math.max(size, editionTeamRoster(edition) ?? size);
  const min = editionRosterMin(edition);
  const rules = readRosterRules(edition.settings);
  const composition = tierLimitsLabel(rules, 'perTeam');
  const range = rankRange(int(edition.minRank) ?? int(eligibility.minRank), int(edition.maxRank) ?? int(eligibility.maxRank));
  const countries = strings(edition.countries);
  const maxPerformance = num(eligibility.maxPerformance);
  return [
    ...(size > 1
      ? [min === roster && roster > size
        ? bbxLine({ key: `${key}.teamsExact`, vars: { size, roster } })
        : min > size
          ? bbxLine({ key: `${key}.teamsMin`, vars: { size, roster, min } })
          : bbxLine({ key: `${key}.teams`, vars: { size, roster } })]
      : [bbxLine({ key: `${key}.individual` })]),
    ...(composition ? [bbxLine({ key: `${key}.composition`, vars: { tiers: composition } })] : []),
    ...(rules?.tiers ?? []).flatMap((tier) => {
      const tierValues = tierRange(tier, rules!.metric);
      return tierValues ? [bbxLine({ key: `${key}.tier.${rules!.metric}`, vars: { tier: tier.name, range: tierValues } })] : [];
    }),
    ...(range ? [bbxLine({ key: rules?.bws ? `${key}.rankBws` : `${key}.rank`, vars: { range } })] : []),
    ...(rules?.bws ? [bbxLine({ key: rules.bws.badgesSince ? `${key}.bwsSince` : `${key}.bws`, vars: { date: rules.bws.badgesSince ?? '' } })] : []),
    ...(maxPerformance ? [bbxLine({ key: `${key}.performance`, vars: { pp: maxPerformance } })] : []),
    ...(countries.length ? [bbxLine({ key: `${key}.countries`, vars: { countries: countries.join(', ') } })] : []),
  ];
}

/** Rules of every match, from the edition defaults: only the ones staff set. */
export function mapMatchRules(edition: Row): BbxLine[] {
  const facts = refereeRulesFacts({ editionSettings: edition.settings });
  const key = 'edition.formatGuide.match';
  const lines: BbxLine[] = [];
  const add = (name: string, vars?: FormatLine['vars']) => lines.push(bbxLine({ key: `${key}.${name}`, vars }));
  if (facts.winConditionLabel !== '—') add('winCondition', { condition: facts.winConditionLabel });
  if (facts.bansPerTeam) add(facts.banOrder === 'abba' ? 'bansAbba' : 'bans', { count: facts.bansPerTeam });
  if (facts.tierBan) add('tierBan', { count: facts.tierBan.perTeam, tier: facts.tierBan.tier });
  if (facts.protectsPerTeam) add('protects', { count: facts.protectsPerTeam });
  if (facts.protectsPerTeam && facts.blindProtects) add('blindProtects');
  if (facts.rollOutcome === 'higher_seed_chooses') add('higherSeed');
  if (facts.lineupTiers) add('lineupTiers', { tiers: facts.lineupTiers });
  if (facts.fmRules?.minMods) add('fmMinMods', { count: facts.fmRules.minMods });
  if (facts.lineupMode === 'flexible') add('lineupFlexible');
  if (facts.timeoutsPerTeam) add('timeouts', { count: facts.timeoutsPerTeam });
  if (facts.warmups) add('warmups');
  return lines;
}

/** The format of the edition explained from its divisions, rounds and rules. */
export function mapFormat(
  edition: Row,
  divisionRows: Array<{ id: number; name: string; settings: unknown }>,
  rounds: Row[],
  ctx: BbxMapContext,
): NonNullable<BbxEditionContext['format']> {
  return {
    divisions: divisionRows.map((division) => ({
      id: division.id,
      name: divisionRows.length > 1 ? division.name : null,
      steps: describeFormat(summarizeFormat(formatInputFromDivision(division.settings, edition.settings))).map((step) => ({
        kind: step.kind,
        titleLabelKey: step.title.key,
        titleLabel: null,
        lines: step.lines.map(bbxLine),
        tiebreakers: step.tiebreakers.map(({ key }) => ({ labelKey: key, label: null })),
      })),
      rounds: rounds
        .filter((round) => int(round.division_id) === division.id)
        .sort((a, b) => (int(a.index) ?? 0) - (int(b.index) ?? 0))
        .map((row) => {
          const round = mapRound(row, ctx);
          const facts = refereeRulesFacts({ roundSettings: row.settings, editionSettings: edition.settings });
          const drafts = facts.format !== 'qualifier' && facts.format !== 'play_all';
          return {
            id: round.id,
            name: round.name,
            href: round.href,
            startsAt: round.startsAt,
            endsAt: round.endsAt,
            // A qualifier plays the whole pool: a best-of means nothing there.
            bestOfValue: drafts ? round.bestOfValue : null,
            bansLabel: drafts && facts.bansPerTeam != null ? String(facts.bansPerTeam) : null,
            protectsLabel: drafts && facts.protectsPerTeam != null ? String(facts.protectsPerTeam) : null,
            mappool: round.mappool && { name: round.mappool.name, href: round.mappool.href },
          };
        }),
    })),
    requirements: mapRequirements(edition),
    match: mapMatchRules(edition),
  };
}

/* ------------------------------------------------------------ data loading */

export type BbxContextDeps = SiteBundleDeps & { frontendUrl: string; stats: StatsService };

function editionLivePace(edition: Row): boolean {
  return record(record(edition.settings).structure).pace === 'live';
}

const GAMEMODE_LABELS: Record<string, string> = { osu: 'osu!', taiko: 'taiko', fruits: 'catch', mania: 'mania' };

function compactRank(value: number): string {
  return value >= 1000 ? `#${Math.round(value / 1000)}K` : `#${value}`;
}

/** "#100K - #999K", "#100K+", "≤ #999K" or null when the edition has no rank limit. */
function rankRange(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return `${compactRank(min)} - ${compactRank(max)}`;
  if (min != null) return `${compactRank(min)}+`;
  return max == null ? null : `≤ ${compactRank(max)}`;
}

/** Extras of an edition card on the tournament page: short facts, dates and staff. */
export function mapEditionCard(edition: Row, lng: BbxLng, timeZone: string) {
  const mode = str(edition.gamemode);
  const size = int(edition.teamSize);
  const day = (value: unknown) => {
    const date = value == null ? null : new Date(value as string | Date);
    if (!date || Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat(lng, { dateStyle: 'medium', timeZone }).format(date);
  };
  const staff = listOf(edition.staff).map((person) => ({
    name: str(person.name) ?? '', avatarUrl: str(person.avatar), role: str(person.role),
  })).filter((person) => person.name);
  return {
    facts: [mode ? GAMEMODE_LABELS[mode] ?? mode : null, size ? `${size}v${size}` : null, rankRange(int(edition.minRank), int(edition.maxRank))]
      .filter((fact): fact is string => fact != null),
    datesLabel: [day(edition.startsAt), day(edition.endsAt)].filter(Boolean).join(' - ') || null,
    staff,
    staffMore: Math.max(0, (int(edition.staff_count) ?? 0) - staff.length),
  };
}

function editionBlock(edition: Row, tournament: Row, base: string, lng: BbxLng, timeZone: string, now: Date) {
  const media = resolveEditionBrandMedia({ status: edition.status, editionSettings: edition.settings, tournament });
  const color = resolveEditionBrandColor({ status: edition.status, editionSettings: edition.settings, tournament });
  const teamSize = editionTeamSize(edition);
  const gamemode = str(edition.gamemode);
  return {
    id: int(edition.id) ?? 0,
    name: str(edition.name) ?? '',
    shortName: str(edition.shortName),
    description: str(edition.description),
    ...statusBlock('edition', str(edition.status) ?? 'draft'),
    gamemode,
    teamSize: int(edition.teamSize),
    livePace: editionLivePace(edition),
    formatLabel: [teamSize ? `${teamSize}v${teamSize}` : null, gamemode?.toUpperCase()].filter(Boolean).join(' · ') || null,
    teamFormation: editionTeamFormation(edition),
    registrationOpen: isRegistrationOpen(edition, now.getTime()),
    coverUrl: media.cover ?? media.banner ?? media.icon,
    registrationOpensAt: formatWhen(edition.registrationOpensAt, lng, timeZone),
    registrationClosesAt: formatWhen(edition.registrationClosesAt, lng, timeZone),
    startsAt: formatWhen(edition.startsAt, lng, timeZone),
    endsAt: formatWhen(edition.endsAt, lng, timeZone),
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
  const { view } = query;
  const manifest = BBX_EDITION_VIEWS[view];
  const viewer = await getEditionViewer(new DrizzleEditionRepository(deps.dbRead, deps.dbWrite), editionId, {
    includeDrafts: drafts,
    canViewDrafts: drafts,
  }) as Row & { tournament: Row };
  const tournament = viewer.tournament;
  const tournamentId = int(tournament.id) ?? 0;
  // The tournament language writes the page; links keep the locale segment the visitor is on.
  const lng = readTournamentLanguage(tournament.settings) ?? query.lng;
  const base = editionBaseUrl(deps.frontendUrl, query.lng, tournamentId, editionId);

  const timeZone = contextTimeZone(tournament.settings, viewer.settings);

  const bundleSources = bundleSourcesFor(manifest.sources);
  const wantsPlayers = manifest.sources.some((s) => s === 'players' || s === 'player' || s === 'team' || s === 'teams');
  const sources = new Set(manifest.sources);
  const modules = resolveEditionModules(viewer);
  const wantsStats = sources.has('stats') && (view === 'stats' || modules.stats !== false);
  const [bundle, playerRows, divisionRows, pages, bracketsBundle] = await Promise.all([
    bundleSources.length
      ? buildSiteBundle(deps, editionId, { sourcesRaw: bundleSources.join(',') })
      : Promise.resolve(null),
    wantsPlayers ? listSitePlayers(deps.dbRead, editionId) : Promise.resolve([]),
    deps.dbRead.select({
      id: divisions.id, name: divisions.name, slug: divisions.slug, color: divisions.color, settings: divisions.settings,
    })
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
    timeZone,
    slotColors: editionSlotColors(viewer.settings),
    mappools: rows(bundle?.mappools),
  };

  const activeKey = view.endsWith('_detail') ? view.replace(/_detail$/, 's').replace('matchs', 'matches') : view;
  const hasDraft = editionTeamFormation(viewer) === 'staff' && await hasPublicDraft(deps.dbRead, editionId);
  const nav = [
    ...enabledEditionSections(modules, pages).map((section) => ({
      key: section.key,
      labelKey: section.labelKey as string,
      label: null,
      href: section.segment ? `${base}/${section.segment}` : base,
      active: section.key === activeKey,
    })),
    ...(hasDraft ? [{
      key: 'draft', labelKey: 'edition.captainDraft', label: null, href: `${base}/draft`, active: false,
    }] : []),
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
    tournament: tournamentBlock(tournament, deps.frontendUrl, query.lng),
    edition: editionBlock(viewer, tournament, base, lng, timeZone, now),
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
  if (sources.has('highlights')) context.highlights = mapHighlights(visibleMatches(), now, teamRows.length);
  if (sources.has('teams')) {
    lists.teams = rows(bundle?.teams)
      .map((row) => mapTeamWithPlayers(row, playerRows as Row[], ctx))
      .filter((team) => matchesSearch(q, team.name));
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
  if (sources.has('format')) context.format = mapFormat(viewer, divisionRows, rows(bundle?.rounds), ctx);
  if (sources.has('registration')) context.registration = buildRegistration(viewer, now);

  if (manifest.paginated && lists[manifest.paginated]) {
    const segment = VIEW_SEGMENTS[view];
    const viewUrl = segment ? `${base}/${segment}` : base;
    const params = manifest.params ?? [];
    // Parameters the view does not take are ignored (`?status=` on teams…).
    const taken = Object.fromEntries(
      Object.entries(listParams(query)).filter(([name]) => (params as string[]).includes(name)),
    ) as ListQuery;
    context.filters = buildFilters(params, taken, viewUrl, {
      rounds,
      divisions: context.divisions,
      tiers: (readRosterRules(viewer.settings)?.tiers ?? []).map((tier) => tier.name),
    });
    const { items, pagination } = paginate(
      filterRows(lists[manifest.paginated] as object[], taken), query.page, viewUrl, taken, taken.limit,
    );
    lists[manifest.paginated] = items;
    context.pagination = pagination;
  }
  Object.assign(context, lists);
  if (sources.has('matches')) context.matchGroups = groupMatches(lists.matches as MatchBlock[], timeZone);
  if (sources.has('lobbies')) context.lobbyGroups = groupLobbies(lists.lobbies as ReturnType<typeof mapLobby>[], timeZone);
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
          // The cover would give away a map whose pool is not published.
          metadata: sql<unknown>`case when ${mappools.published} then ${beatmaps.metadata} end`,
        }).from(matchScores)
          .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
          .leftJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
          .where(eq(matchScores.match_id, match.id));
        context.match = {
          ...match,
          games: mapGames(scores, match.home?.id ?? null, match.away?.id ?? null, ctx.slotColors),
          rundown: mapRundown(row, match.home?.name ?? 'TBD', match.away?.name ?? 'TBD', scores, ctx.slotColors),
        };
      }
    } else if (manifest.entity === 'team') {
      const row = id == null ? undefined : ctx.teams.get(id);
      context.team = row
        ? mapTeamWithPlayers(row, playerRows as Row[], ctx)
        : null;
      const { items, pagination } = paginate(
        row ? visibleMatches().filter((match) => match.home?.id === id || match.away?.id === id) : [],
        query.page,
        `${base}/teams/${id}`,
      );
      context.teamMatches = items;
      context.matchGroups = groupMatches(items, timeZone);
      context.pagination = pagination;
    } else if (manifest.entity === 'player') {
      const row = (playerRows as Row[]).find((p) => Number(p.id) === id);
      const player = row ? mapPlayer(row, ctx) : null;
      context.player = player;
      const teamId = player?.team?.id;
      const { items, pagination } = paginate(
        teamId == null ? [] : visibleMatches().filter((match) => match.home?.id === teamId || match.away?.id === teamId),
        query.page,
        `${base}/players/${id}`,
      );
      context.matchGroups = groupMatches(items, timeZone);
      context.pagination = pagination;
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
  messages?: Array<{
    authorRole?: unknown; message?: unknown; createdAt?: unknown; via?: unknown;
    attachments?: Array<{ name?: unknown; url?: unknown; contentType?: unknown; size?: unknown }>;
  }>;
};

export type BbxMeDeps = {
  dbRead: Database;
  roster: Pick<RosterService, 'getMeInEdition' | 'listMyInvites'>;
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

function fileSize(bytes: number | null): string | null {
  if (bytes == null) return null;
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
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
      viaLabelKey: message.via === 'web' || message.via === 'dashboard' ? `screening.via.${message.via}` : null,
      viaLabel: null,
      attachments: (message.attachments ?? [])
        .map((file) => ({
          name: str(file.name) ?? '',
          url: str(file.url) ?? '',
          isImage: str(file.contentType)?.startsWith('image/') === true,
          sizeLabel: fileSize(int(file.size)),
        }))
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
  options: { lng: BbxLng; base: string; screening: boolean; invites?: boolean },
): Promise<BbxMe | null> {
  const [[user], mine, screening, invites] = await Promise.all([
    deps.dbRead.select({ username: users.username, avatarUrl: users.avatarUrl, discordId: users.discordId })
      .from(users).where(eq(users.id, userId)).limit(1),
    deps.roster.getMeInEdition(editionId, userId),
    options.screening && deps.appeals ? deps.appeals.getMine(editionId, userId) : Promise.resolve(undefined),
    options.invites ? deps.roster.listMyInvites(editionId, userId) : Promise.resolve(undefined),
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
  const roster = teamId == null ? [] : await listSitePlayers(deps.dbRead, editionId) as Row[];
  const playerStatus = str(player?.status) ?? 'registered';
  type Invite = NonNullable<typeof invites>['received'][number];
  const mapInvite = (invite: Invite) => ({
    id: invite.id,
    team: {
      id: invite.team_id,
      name: invite.teamName,
      logoUrl: invite.teamLogoUrl,
      href: `${options.base}/teams/${invite.team_id}`,
    },
    username: invite.username,
    avatarUrl: invite.avatarUrl,
  });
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
    team: team ? mapTeamWithPlayers(team, roster, ctx) : null,
    ...(invites ? {
      invites: {
        canInvite: invites.canInvite,
        received: invites.received.map(mapInvite),
        requests: invites.requests.map(mapInvite),
        sent: invites.sent.map(mapInvite),
      },
    } : {}),
    ...(options.screening ? { screening: mapScreening(screening, options.lng) } : {}),
  };
}

/** Tournament hub context (`home`): tournament block + its public editions. */
export async function buildBbxTournamentContext(
  deps: BbxContextDeps,
  tournamentId: number,
  urlLng: BbxLng,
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
  const settings = record(tournament.settings);
  const lng = readTournamentLanguage(settings) ?? urlLng;
  const media = resolveEditionBrandMedia({ status: 'active', tournament });
  return {
    contextVersion: BBX_CONTEXT_VERSION,
    view: 'home',
    lng,
    generatedAt: now.toISOString(),
    tournament: {
      ...tournamentBlock(tournament as Row, deps.frontendUrl, urlLng),
      description: str(tournament.description),
      bannerUrl: media.banner ?? media.cover,
      isVerified: [settings.verified, settings.is_verified, settings.isVerified].includes(true),
    },
    editions: list.map((edition) => {
      const timeZone = contextTimeZone(tournament.settings, edition.settings);
      const base = editionBaseUrl(deps.frontendUrl, urlLng, tournamentId, Number(edition.id));
      return {
        ...editionBlock(edition, tournament as Row, base, lng, timeZone, now),
        ...mapEditionCard(edition, lng, timeZone),
      };
    }),
  };
}
