import {
  BBX_PAGE_SIZE,
  BBX_PAGE_SIZES,
  type BbxDivision,
  type BbxEditionContextQuery,
  type BbxFilters,
  type BbxListPhase,
} from '@osutourney/contracts';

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

type ListQuery = Pick<BbxEditionContextQuery, 'q' | 'status' | 'round' | 'division' | 'limit'>;

/** Keeps the rows of the chosen status, round and division. */
export function filterRows<T extends object>(rows: T[], query: ListQuery): T[] {
  return rows.filter((item) => {
    const row = item as Partial<Phased> & { roundId?: number | null; divisionId?: number | null };
    if (query.status && phaseOf({ isLive: row.isLive === true, isFinished: row.isFinished === true }) !== query.status) return false;
    if (query.round != null && row.roundId !== query.round) return false;
    return query.division == null || row.divisionId === query.division;
  });
}

/** Query of a list view that its links keep (everything but the page). */
export function listParams(query: ListQuery): Record<string, string | number | undefined> {
  return { q: query.q, status: query.status, round: query.round, division: query.division, limit: query.limit };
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
  data: { rounds: Array<{ id: number; name: string; divisionId: number | null }>; divisions: BbxDivision[] },
): BbxFilters {
  const multiDivision = data.divisions.length > 1;
  const divisionName = new Map(data.divisions.map((division) => [division.id, division.name]));
  const option = (value: string | number, label: string | null, labelKey: string | null = null) =>
    ({ value: String(value), label, labelKey });
  const filter = (value: string | number | undefined, options: ReturnType<typeof option>[]) =>
    ({ value: value == null ? '' : String(value), options });
  return {
    active: Boolean(query.q || query.status || query.round != null || query.division != null),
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
      limit,
      prevHref: current > 1 ? href(current - 1) : null,
      nextHref: current < pages ? href(current + 1) : null,
      pageHref: href('{page}'),
    },
  };
}
