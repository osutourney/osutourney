import { MATCH_PHASE_ACCENT, matchPhase } from '@osutourney/rules/match-phase';
import type { Rating } from '@osutourney/contracts/community';
import {
  beatmapSlotSortKey,
  resolveSlotColor,
  withDefaultSlotColors,
  slotPrefixOf,
} from '@osutourney/contracts';
import { type BbxLng } from '@osutourney/contracts/bbx-context';
import { formatBestOfForRound } from '@osutourney/rules/referee-rules-facts';
import { humanizeOptionValue } from '@osutourney/rules/staff-card';
import { statusBadgeType, statusLabelKey } from '@osutourney/rules/status-tone';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { readTournamentSettings } from '@osutourney/contracts/stored-tournament-settings';

/* ------------------------------------------------------------ pure formatting */

export type Row = Record<string, unknown>;

type When = { at: string; label: string; dayLabel: string; timeLabel: string; zonedLabel: string } | null;

export const LIVE_STATUSES = new Set(['live', 'in_progress', 'ongoing', 'playing', 'running', 'lobby_open', 'locked']);

export const FINISHED_STATUSES = new Set(['completed', 'finished', 'done', 'forfeit', 'closed', 'scores_locked', 'cancelled', 'canceled']);

export const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

export const num = (value: unknown): number | null => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const int = (value: unknown): number | null => {
  const n = num(value);
  return n != null && Number.isInteger(n) ? n : null;
};

export const record = (value: unknown): Row =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};

export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];

/** The tournament's time zone, else the edition's, else UTC; one the runtime does not know is UTC. */
export function contextTimeZone(tournamentSettings: unknown, editionSettings?: unknown): string {
  const zone = str(readTournamentSettings(tournamentSettings).timezone) ?? str(readEditionSettings(editionSettings).timezone) ?? 'UTC';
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
  /** Public reviews of each pool, by id. */
  poolRatings?: Map<string, Rating>;
};

export const whenOf = (value: unknown, ctx: BbxMapContext) => formatWhen(value, ctx.lng, ctx.timeZone);

/** First `http(s)` URL among `keys` of `row.result` and `row`. */
export function urlOf(row: Row, ...keys: string[]): string | null {
  const result = record(row.result);
  for (const key of keys) {
    const value = str(result[key]) ?? str(row[key]);
    if (value && /^https?:\/\//i.test(value)) return value;
  }
  return null;
}

export const listOf = (value: unknown): Row[] => (Array.isArray(value) ? value as Row[] : []);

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
export function editionSlotColors(settings: unknown): Record<string, string> {
  const own = record(record(settings).slotColors ?? record(record(settings).appearance).slotColors);
  const valid = Object.entries(own).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && /^#[0-9a-f]{6}$/i.test(entry[1]));
  return withDefaultSlotColors(Object.fromEntries(valid));
}

export function bestOfLabel(ctx: BbxMapContext, roundId: number | null): string | null {
  const round = roundId == null ? undefined : ctx.rounds.get(roundId);
  if (!round && ctx.editionSettings == null) return null;
  const label = str(formatBestOfForRound(round?.settings, ctx.editionSettings));
  // The shared helper writes "—" when no best-of is configured; here that is no label.
  return label === '—' ? null : label;
}

/** "BO9" → "9". */
export const bestOfValue = (label: string | null) => label?.replace(/^BO\s*/i, '') ?? null;

export function teamRef(ctx: BbxMapContext, id: number | null) {
  if (id == null) return null;
  const team = ctx.teams.get(id);
  return {
    id,
    name: str(team?.name) ?? `#${id}`,
    logoUrl: str(team?.logoUrl),
    href: `${ctx.base}/teams/${id}`,
  };
}

/** Side of the winning team: `a` is home, `b` is away. */
export function winnerSide(winnerId: unknown, homeId: number | null, awayId: number | null) {
  if (winnerId == null) return null;
  if (winnerId === homeId) return 'a' as const;
  return winnerId === awayId ? 'b' as const : null;
}

/** Division of a row, or the one of its round. */
export function divisionOf(row: Row, ctx: BbxMapContext): number | null {
  const roundId = int(row.round_id);
  return int(row.division_id) ?? (roundId == null ? null : int(ctx.rounds.get(roundId)?.division_id));
}

/** Where the match stands for a visitor, with the accent its card takes. */
export function phaseBlock(status: string, scheduledAt: unknown, hasTeams: boolean, ctx: BbxMapContext) {
  const at = scheduledAt instanceof Date ? scheduledAt : str(scheduledAt);
  const phase = matchPhase({ status, scheduledAt: at, hasTeams, now: ctx.now });
  return {
    phase,
    phaseLabelKey: `edition.matchPhase.${phase}`,
    phaseLabel: null,
    phaseColor: MATCH_PHASE_ACCENT[phase] ?? null,
  };
}

