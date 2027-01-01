import { z } from 'zod';
import { httpUrlSchema } from './json.js';
import { readLobbySettings } from './lobby-settings.js';

const httpUrl = httpUrlSchema(500);

/**
 * Typed metadata of a match, stored inside `matches.result` (jsonb) next to the score:
 * stream and VOD links, an event label (showmatch, losers final...) and a hidden flag.
 */
const broadcastOverrideSchema = z
  .object({
    streamTitle: z.string().max(500).optional(),
    announcement: z.string().max(2000).optional(),
    startingSoon: z.string().max(1000).optional(),
  })
  .partial();

/** A match keeps every link it had: a stream cut short gets a new one after the old. */
const linkList = z.array(httpUrl).max(10);

export const matchLinksSchema = z.object({ streamUrls: linkList.optional(), vodUrls: linkList.optional() });
export type MatchLinksDto = z.infer<typeof matchLinksSchema>;

export const matchMetaSchema = z.object({
  /** The stream to watch: the last one added. */
  streamUrl: httpUrl.nullish(),
  /** The first recording. */
  vodUrl: httpUrl.nullish(),
  streamUrls: linkList.optional(),
  vodUrls: linkList.optional(),
  eventLabel: z.string().trim().max(64).nullish(),
  hidden: z.boolean().optional(),
  /** Optional per-match override of edition/round broadcast templates. */
  broadcast: broadcastOverrideSchema.optional(),
});
export type MatchMeta = z.infer<typeof matchMetaSchema>;

/** Body of `PATCH matches/:id/meta`; an empty string or null clears a field. */
export const patchMatchMetaSchema = z.object({
  streamUrl: z.union([httpUrl, z.literal('')]).nullish(),
  vodUrl: z.union([httpUrl, z.literal('')]).nullish(),
  /** Whole lists, which win over the single fields; empty clears. */
  streamUrls: linkList.optional(),
  vodUrls: linkList.optional(),
  eventLabel: z.string().trim().max(64).nullish(),
  hidden: z.boolean().optional(),
  /** Pass `null` to clear match-level broadcast overrides. */
  broadcast: broadcastOverrideSchema.nullish(),
});
export type PatchMatchMetaDto = z.infer<typeof patchMatchMetaSchema>;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function parseIndex(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/**
 * Edition / bracket match index (`#N`) — never the DB id.
 * Prefers an explicit value, then match row, `result`, lobby `settings`.
 */
export function editionMatchIndex(
  preferred: number | null | undefined,
  matchRow?: Record<string, unknown> | null,
  lobbyRow?: Record<string, unknown> | null,
): number | undefined {
  const match = matchRow ?? {};
  const lobby = lobbyRow ?? {};
  const settings = readLobbySettings(lobby.settings);
  const result = asRecord(match.result) ?? {};
  const candidates = [
    preferred,
    match.match_index,
    match.matchIndex,
    result.match_index,
    result.matchIndex,
    settings.match_index,
    settings.matchIndex,
  ];
  for (const value of candidates) {
    const parsed = parseIndex(value);
    if (parsed != null) return parsed;
  }
  return undefined;
}

/** Reads the typed metadata out of a free-form `matches.result`; invalid values are ignored. */
export function readMatchMeta(result: unknown): MatchMeta {
  const raw = result && typeof result === 'object' ? result as Record<string, unknown> : {};
  const link = (value: unknown) => {
    const candidate = text(value);
    return candidate && httpUrl.safeParse(candidate).success ? candidate : undefined;
  };
  const broadcastParsed = broadcastOverrideSchema.safeParse(raw.broadcast);
  const broadcast = broadcastParsed.success
    ? Object.fromEntries(
        Object.entries(broadcastParsed.data).filter(([, value]) => typeof value === 'string' && value.trim()),
      )
    : undefined;
  const links = (list: unknown, single: unknown) => {
    const found = (Array.isArray(list) ? list : [single]).flatMap((value) => link(value) ?? []);
    return found.length > 0 ? found : undefined;
  };
  const streamUrls = links(raw.streamUrls, raw.streamUrl);
  const vodUrls = links(raw.vodUrls, raw.vodUrl);
  return {
    streamUrl: streamUrls?.at(-1),
    vodUrl: vodUrls?.[0],
    streamUrls,
    vodUrls,
    eventLabel: text(raw.eventLabel),
    hidden: raw.hidden === true ? true : undefined,
    broadcast: broadcast && Object.keys(broadcast).length > 0 ? broadcast : undefined,
  };
}

/** Merges a metadata patch into `matches.result`, dropping the fields that were cleared. */
export function mergeMatchMeta(result: unknown, patch: PatchMatchMetaDto): Record<string, unknown> {
  const base = result && typeof result === 'object' && !Array.isArray(result)
    ? { ...(result as Record<string, unknown>) }
    : {};
  for (const key of ['streamUrl', 'vodUrl', 'eventLabel'] as const) {
    if (patch[key] === undefined) continue;
    const value = typeof patch[key] === 'string' ? (patch[key] as string).trim() : '';
    if (value) base[key] = value;
    else delete base[key];
    if (key !== 'eventLabel') delete base[`${key}s`];
  }
  // The single field stays next to its list for the readers that show one link.
  for (const [list, single, pick] of [['streamUrls', 'streamUrl', -1], ['vodUrls', 'vodUrl', 0]] as const) {
    const values = patch[list];
    if (values === undefined) continue;
    const unique = [...new Set(values)];
    if (unique.length > 0) {
      base[list] = unique;
      base[single] = unique.at(pick);
    } else {
      delete base[list];
      delete base[single];
    }
  }
  if (patch.hidden !== undefined) {
    if (patch.hidden) base.hidden = true;
    else delete base.hidden;
  }
  if (patch.broadcast !== undefined) {
    if (patch.broadcast == null) delete base.broadcast;
    else {
      const next: Record<string, string> = {};
      for (const key of ['streamTitle', 'announcement', 'startingSoon'] as const) {
        const value = patch.broadcast[key]?.trim();
        if (value) next[key] = value;
      }
      if (Object.keys(next).length > 0) base.broadcast = next;
      else delete base.broadcast;
    }
  }
  return base;
}

export type MatchReadinessCode =
  | 'hidden'
  | 'missing_teams'
  | 'missing_schedule'
  | 'missing_referee'
  | 'missing_mp_link'
  | 'missing_vod'
  | 'starts_in'
  | 'overdue'
  | 'lineup_locked'
  | 'late_ban'
  | 'forfeit_due'
  | 'ongoing'
  | 'finished';

export type MatchReadinessNotice = {
  code: MatchReadinessCode;
  severity: 'info' | 'warning' | 'success';
  /** `starts_in` / `overdue`: whole minutes until / since the scheduled time. */
  minutes?: number;
};

export type MatchReadinessInput = {
  now: Date;
  status: string;
  scheduledAt?: string | Date | null;
  homeTeamId?: unknown;
  awayTeamId?: unknown;
  /** Referee user ids of the match lobby. */
  refereeIds?: readonly unknown[];
  /** osu! multiplayer match id/link of the lobby, when it was created. */
  mpLink?: string | null;
  vodUrl?: string | null;
  hidden?: boolean;
  timers?: MatchDeadlineTimers;
};

/** Round/edition timers around the scheduled start; all optional and in seconds. */
export type MatchDeadlineTimers = {
  /** Lineups lock this long before the scheduled start. */
  lineupLockSec?: number;
  /** Bans not made this long after the scheduled start are lost. */
  lateBanSec?: number;
  /** A match that has not started this long after the scheduled start can be forfeited. */
  autoForfeitSec?: number;
};

const positive = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined);

/** Reads the three deadline timers; round timers win over edition timers. */
export function resolveMatchTimers(...sources: unknown[]): MatchDeadlineTimers {
  const out: MatchDeadlineTimers = {};
  for (const source of sources) {
    const raw = source && typeof source === 'object' ? source as Record<string, unknown> : {};
    out.lineupLockSec = positive(raw.lineupLockSec) ?? out.lineupLockSec;
    out.lateBanSec = positive(raw.lateBanSec) ?? out.lateBanSec;
    out.autoForfeitSec = positive(raw.autoForfeitSec) ?? out.autoForfeitSec;
  }
  return out;
}

const FINISHED = new Set(['completed', 'finished', 'closed', 'forfeit']);
const ONGOING = new Set(['in_progress', 'ongoing', 'live', 'playing', 'started']);

/**
 * Preparation notices of a match (referee-sheet "Missing referee / mp link / vod link / Ongoing /
 * Finished"): pure, so the dashboard list and the lobby overview show the same thing.
 */
export function matchReadiness(input: MatchReadinessInput): MatchReadinessNotice[] {
  const notices: MatchReadinessNotice[] = [];
  const finished = FINISHED.has(input.status);
  const ongoing = ONGOING.has(input.status);
  if (input.hidden) notices.push({ code: 'hidden', severity: 'info' });

  if (finished) {
    notices.push({ code: 'finished', severity: 'success' });
    if (!input.mpLink) notices.push({ code: 'missing_mp_link', severity: 'warning' });
    if (!input.vodUrl) notices.push({ code: 'missing_vod', severity: 'warning' });
    return notices;
  }

  if (!input.homeTeamId || !input.awayTeamId) notices.push({ code: 'missing_teams', severity: 'warning' });
  if (ongoing) {
    notices.push({ code: 'ongoing', severity: 'info' });
    if (!input.mpLink) notices.push({ code: 'missing_mp_link', severity: 'warning' });
    return notices;
  }

  if (!input.refereeIds || input.refereeIds.length === 0) {
    notices.push({ code: 'missing_referee', severity: 'warning' });
  }
  const scheduled = input.scheduledAt ? new Date(input.scheduledAt) : undefined;
  if (!scheduled || Number.isNaN(scheduled.getTime())) {
    notices.push({ code: 'missing_schedule', severity: 'warning' });
    return notices;
  }
  const minutes = Math.round((scheduled.getTime() - input.now.getTime()) / 60_000);
  if (minutes >= 0) notices.push({ code: 'starts_in', severity: 'info', minutes });
  else notices.push({ code: 'overdue', severity: 'warning', minutes: -minutes });

  const timers = input.timers ?? {};
  const lateBy = -minutes * 60;
  if (timers.lineupLockSec && minutes * 60 <= timers.lineupLockSec) {
    notices.push({ code: 'lineup_locked', severity: 'info' });
  }
  if (timers.lateBanSec && lateBy >= timers.lateBanSec) notices.push({ code: 'late_ban', severity: 'warning' });
  if (timers.autoForfeitSec && lateBy >= timers.autoForfeitSec) {
    notices.push({ code: 'forfeit_due', severity: 'warning' });
  }
  return notices;
}