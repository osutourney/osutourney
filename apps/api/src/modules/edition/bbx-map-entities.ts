import { loadApiEnv } from '@osutourney/config';
import {
  beatmapPreviewUrl,
  formatBeatmapDuration,
  mpCommandsForBeatmap,
  resolveSlotColor,
  sortBySlot,
} from '@osutourney/contracts';
import { type BbxLng } from '@osutourney/contracts/bbx-context';
import { gamemodeIndex, playedBeatmapStats } from '@osutourney/rules/beatmap-stats';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { humanizeOptionValue } from '@osutourney/rules/staff-card';
import { deriveRoundStatus } from '@osutourney/competition';
import {
  type Row,
  LIVE_STATUSES,
  FINISHED_STATUSES,
  str,
  num,
  int,
  record,
  strings,
  formatRank,
  flagUrl,
  formatMods,
  statusBlock,
  phaseBlock,
  type BbxMapContext,
  whenOf,
  winnerSide,
  urlOf,
  listOf,
  slotCounts,
  bestOfLabel,
  bestOfValue,
  teamRef,
  divisionOf,
} from './bbx-map-shared.js';
import { readMappoolLinks } from '@osutourney/contracts/features';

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

/** Formats with a text in the catalog (`edition.roundFormats.<format>`). */
const ROUND_FORMATS = new Set(['team_match', 'qualifier', 'play_all']);

function roundFormat(settings: unknown) {
  const format = str(record(settings).format);
  if (!format) return { formatLabelKey: null, formatLabel: null };
  return ROUND_FORMATS.has(format)
    ? { formatLabelKey: `edition.roundFormats.${format}`, formatLabel: null }
    : { formatLabelKey: null, formatLabel: humanizeOptionValue(format) };
}

export function editionBaseUrl(frontendUrl: string, lng: BbxLng, tournamentId: number, editionId: number) {
  return `${frontendUrl.replace(/\/+$/, '')}/${lng}/tournaments/${tournamentId}/editions/${editionId}`;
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
    ...phaseBlock(status, row.scheduledAt, homeId != null && awayId != null, ctx),
    isLive: LIVE_STATUSES.has(status),
    isFinished: FINISHED_STATUSES.has(status),
    canRemind: !FINISHED_STATUSES.has(status),
    bestOf: int(row.bestOf),
    bestOfLabel: bestOf,
    bestOfValue: bestOfValue(bestOf),
    eventLabel: readMatchMeta(row.result).eventLabel ?? null,
    scheduledAt: whenOf(row.scheduledAt, ctx),
    home: side(homeId, homeScore),
    away: side(awayId, awayScore),
    scoreLabel: homeScore != null && awayScore != null ? `${homeScore} - ${awayScore}` : 'vs',
    winner: winnerSide(winnerId, homeId, awayId),
    streamUrl: urlOf(row, 'streamUrl', 'stream_url'),
    vodUrl: urlOf(row, 'vodUrl', 'vod_url'),
    vods: vodsOf(row),
    href: `${ctx.base}/matches/${id}`,
  };
}

/** The recordings of a match, numbered when it was cut in parts. */
function vodsOf(row: Row) {
  const list = readMatchMeta(row.result).vodUrls ?? [urlOf(row, 'vodUrl', 'vod_url')].flatMap((href) => href ?? []);
  return list.map((href, index) => ({ href, part: list.length > 1 ? String(index + 1) : '' }));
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
  const osuId = str(row.osuId);
  return {
    id: int(row.id) ?? 0,
    username: str(row.username) ?? '',
    avatarUrl: str(row.avatarUrl),
    countryCode,
    flagUrl: flagUrl(countryCode),
    osuUrl: osuId ? `https://osu.ppy.sh/users/${encodeURIComponent(osuId)}` : null,
    discordUsername: str(row.discordUsername),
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

function mappackDownloadUrl(mappoolId: number) {
  return `${loadApiEnv().API_PUBLIC_URL.replace(/\/$/, '')}/site/mappools/${mappoolId}/pack`;
}

export function mapMappool(row: Row, ctx: BbxMapContext) {
  const id = int(row.id) ?? 0;
  const roundId = int(row.round_id);
  const maps = sortBySlot(listOf(row.beatmaps), (map) => str(map.slot) ?? '');
  const beatmaps = maps.map((map) => mapBeatmap(map, ctx.slotColors));
  const stars = beatmaps.map((map) => map.starRating).filter((value): value is number => value != null);
  const rules = record(row.rules);
  const meta = record(row.metadata);
  const mappackUrl = row.mappackStatus === 'ready' ? mappackDownloadUrl(id) : null;
  const rating = ctx.poolRatings?.get(String(id));
  return {
    id,
    ratingLabel: rating?.average == null ? null : `${rating.average.toFixed(1)} / 5 · ${rating.count}`,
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
    showcases: readMappoolLinks(row.links).showcaseUrls.map((href, index, all) => ({
      href, part: all.length > 1 ? String(index + 1) : '',
    })),
    streamUrl: readMappoolLinks(row.links).streamUrls.at(-1) ?? null,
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
  const people = [row.participants, settings.participants].find((list): list is unknown[] => Array.isArray(list)) ?? [];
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
