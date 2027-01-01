import {
  BBX_PAGE_SIZE,
  BBX_PAGE_SIZES,
  type BbxDivision,
  type BbxEditionContext,
  type BbxEditionContextQuery,
  type BbxFilters,
} from '@osutourney/contracts/bbx-context';
import { type BbxListPhase } from '@osutourney/contracts/bbx-context-entities';

/* Order, filters and pages of the list views of a bbx context. Pure. */

/** A match or lobby that starts late is still "next" for this long. */
const LATE_GRACE_MS = 6 * 60 * 60 * 1000;

type Phased = { isLive: boolean; isFinished: boolean };

export function phaseOf(row: Phased): BbxListPhase {
  if (row.isLive) return 'live';
  return row.isFinished ? 'finished' : 'upcoming';
}

/**
 * What is on now first, then the closest upcoming, those without a date, those whose date
 * passed without being played, and finally the finished ones, latest first. Ties keep
 * their original order.
 */
export function sortByProximity<T extends Phased>(rows: T[], when: (row: T) => string | null | undefined, now: Date): T[] {
  const lateFrom = now.getTime() - LATE_GRACE_MS;
  const keyed = rows.map((row) => {
    const iso = when(row);
    const at = iso ? new Date(iso).getTime() : null;
    const phase = phaseOf(row);
    if (phase === 'live') return { row, rank: 0, order: at ?? Infinity };
    if (phase === 'finished') return { row, rank: 4, order: at == null ? Infinity : -at };
    if (at == null) return { row, rank: 2, order: 0 };
    return at >= lateFrom ? { row, rank: 1, order: at } : { row, rank: 3, order: -at };
  });
  return keyed
    .sort((a, b) => a.rank - b.rank || (a.order === b.order ? 0 : a.order - b.order))
    .map((item) => item.row);
}

export type ListQuery = Pick<BbxEditionContextQuery, 'q' | 'status' | 'round' | 'division' | 'tier' | 'limit'>;

/** Keeps the rows of the chosen status, round, division and tier. */
export function filterRows<T extends object>(rows: T[], query: ListQuery): T[] {
  return rows.filter((item) => {
    const row = item as Partial<Phased> & { roundId?: number | null; divisionId?: number | null; tier?: string | null };
    if (query.status && phaseOf({ isLive: row.isLive === true, isFinished: row.isFinished === true }) !== query.status) return false;
    if (query.round != null && row.roundId !== query.round) return false;
    if (query.tier && row.tier !== query.tier) return false;
    return query.division == null || row.divisionId === query.division;
  });
}

/** Query of a list view that its links keep (everything but the page). */
export function listParams(query: ListQuery): Record<string, string | number | undefined> {
  return { q: query.q, status: query.status, round: query.round, division: query.division, tier: query.tier, limit: query.limit };
}

const PHASE_LABEL_KEYS: Record<BbxListPhase, string> = {
  live: 'edition.scheduleLive',
  upcoming: 'edition.scheduleUpcoming',
  finished: 'edition.scheduleFinished',
};

/** The selects of a list view. A filter the view lacks, or with nothing to choose, is null. */
export function buildFilters(
  params: readonly string[],
  query: ListQuery,
  viewUrl: string,
  data: {
    rounds: Array<{ id: number; name: string; divisionId: number | null }>;
    divisions: BbxDivision[];
    tiers?: readonly string[];
  },
): BbxFilters {
  const multiDivision = data.divisions.length > 1;
  const divisionName = new Map(data.divisions.map((division) => [division.id, division.name]));
  const option = (value: string | number, label: string | null, labelKey: string | null = null) =>
    ({ value: String(value), label, labelKey });
  const filter = (value: string | number | undefined, options: ReturnType<typeof option>[]) =>
    ({ value: value == null ? '' : String(value), options });
  const value = (item: string | number | undefined) => (item == null || item === '' ? null : String(item));
  return {
    values: {
      q: value(query.q), status: value(query.status), round: value(query.round), division: value(query.division),
      tier: value(query.tier),
    },
    active: Boolean(query.q || query.status || query.round != null || query.division != null || query.tier),
    clearHref: viewUrl,
    status: params.includes('status')
      ? filter(query.status, (['live', 'upcoming', 'finished'] as const).map((phase) => option(phase, null, PHASE_LABEL_KEYS[phase])))
      : null,
    round: params.includes('round') && data.rounds.length > 1
      ? filter(query.round, data.rounds.map((round) => {
        const division = multiDivision && round.divisionId != null ? divisionName.get(round.divisionId) : undefined;
        return option(round.id, division ? `${round.name} · ${division}` : round.name);
      }))
      : null,
    division: params.includes('division') && multiDivision
      ? filter(query.division, data.divisions.map((division) => option(division.id, division.name)))
      : null,
    tier: params.includes('tier') && data.tiers?.length
      ? filter(query.tier, data.tiers.map((tier) => option(tier, tier)))
      : null,
    limit: filter(query.limit ?? BBX_PAGE_SIZE, BBX_PAGE_SIZES.map((size) => option(size, String(size)))),
  };
}

/**
 * Cuts `items` into the requested page; links point at the public site route of the view
 * and keep its other parameters (search, filters, page size).
 */
export function paginate<T>(
  items: T[],
  page: number,
  viewUrl: string,
  params: Record<string, string | number | undefined> = {},
  limit: number = BBX_PAGE_SIZE,
) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const current = Math.min(Math.max(1, page), pages);
  const kept = Object.entries(params)
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  const href = (n: number | string) => {
    const query = [...(n === 1 ? [] : [`page=${n}`]), ...kept].join('&');
    return query ? `${viewUrl}?${query}` : viewUrl;
  };
  return {
    items: items.slice((current - 1) * limit, current * limit),
    pagination: {
      page: current,
      pages,
      total,
      from: total ? (current - 1) * limit + 1 : 0,
      to: Math.min(total, current * limit),
      limit,
      prevHref: current > 1 ? href(current - 1) : null,
      nextHref: current < pages ? href(current + 1) : null,
      pageHref: href('{page}'),
    },
  };
}

type Match = NonNullable<BbxEditionContext['matches']>[number];
type Lobby = NonNullable<BbxEditionContext['lobbies']>[number];
type Scheduled = { scheduledAt: Match['scheduledAt'] };

const UNSCHEDULED = 'unscheduled';

/** `YYYY-MM-DD` in the time zone. */
const dayKey = (at: string, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(at));

/** Rows by calendar day; those without a date go last. */
function groupByDay<T extends Scheduled>(rows: T[], timeZone: string, latestFirst: boolean) {
  const days = new Map<string, { label: string | null; rows: T[] }>();
  for (const row of rows) {
    const key = row.scheduledAt ? dayKey(row.scheduledAt.at, timeZone) : UNSCHEDULED;
    const day = days.get(key) ?? { label: row.scheduledAt?.dayLabel ?? null, rows: [] };
    day.rows.push(row);
    days.set(key, day);
  }
  const way = latestFirst ? -1 : 1;
  return [...days.entries()]
    .sort(([a], [b]) => {
      if (a === UNSCHEDULED) return 1;
      if (b === UNSCHEDULED) return -1;
      return a.localeCompare(b) * way;
    })
    .map(([key, day]) => ({
      key,
      labelKey: key === UNSCHEDULED ? 'edition.scheduleTimeTbd' : null,
      label: day.label,
      rows: day.rows.sort((a, b) => (a.scheduledAt?.at ?? '').localeCompare(b.scheduledAt?.at ?? '') * way),
    }));
}

const GROUP_LABEL_KEYS: Record<BbxListPhase, string> = { ...PHASE_LABEL_KEYS, finished: 'edition.schedulePlayed' };

/** Matches by phase (live, upcoming, played) and day; the played ones latest first. */
export function groupMatches(matches: Match[], timeZone: string) {
  return (['live', 'upcoming', 'finished'] as const).flatMap((phase) => {
    const rows = matches.filter((match) => phaseOf(match) === phase);
    if (!rows.length) return [];
    return [{
      phase,
      labelKey: GROUP_LABEL_KEYS[phase],
      label: null,
      count: rows.length,
      days: groupByDay(rows, timeZone, phase === 'finished').map(({ rows: list, ...day }) => ({ ...day, matches: list })),
    }];
  });
}

export function groupLobbies(lobbies: Lobby[], timeZone: string) {
  return groupByDay(lobbies, timeZone, false).map(({ rows, ...day }) => ({ ...day, lobbies: rows }));
}
