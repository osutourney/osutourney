/**
 * Group stage rules shared by the server, the dashboard and the public site: how teams
 * are drawn into groups, who plays whom, how a group is ranked and where each place goes.
 */
import { z } from 'zod';
import { groupBypassTeamCount, type GroupBypassLike } from './qualifier-advancement.js';

/** Where a place of the group goes: winners or losers side of the bracket, or eliminated. */
export const groupDestinationSchema = z.enum(['winners', 'losers', 'out']);
export type GroupDestination = z.infer<typeof groupDestinationSchema>;

/** Applied in order after matches won. */
export const groupTiebreakerSchema = z.enum(['map_diff', 'maps_won', 'head_to_head']);
export type GroupTiebreaker = z.infer<typeof groupTiebreakerSchema>;

export const DEFAULT_GROUP_TIEBREAKERS: GroupTiebreaker[] = ['map_diff', 'head_to_head'];
export const MAX_GROUPS = 26;

/** Groups of one category (Challenger, Contender…). Pools take consecutive seeds, best first. */
export const groupPoolSchema = z.object({
  name: z.string().trim().max(32).default(''),
  groups: z.number().int().min(1).max(MAX_GROUPS),
  /** Teams per group. */
  size: z.number().int().min(2).max(16),
  /** Destination of the 1st, 2nd… place. Places without one are eliminated. */
  places: z.array(groupDestinationSchema).max(16).default([]),
});
export type GroupPool = z.infer<typeof groupPoolSchema>;

export const groupStageConfigSchema = z.object({
  pools: z.array(groupPoolSchema).min(1).max(8),
  /** `snake` by seed, `pots` at random within each pot, `manual` placed by staff. */
  draw: z.enum(['snake', 'pots', 'manual']).default('snake'),
  tiebreakers: z.array(groupTiebreakerSchema).max(3).default(DEFAULT_GROUP_TIEBREAKERS)
    .refine((list) => new Set(list).size === list.length, 'Repeated tiebreaker'),
  /** Maps credited to the winner of a forfeit; the maps needed to win when empty. */
  forfeitMaps: z.number().int().min(0).max(20).nullish(),
}).refine((config) => config.pools.reduce((sum, pool) => sum + pool.groups, 0) <= MAX_GROUPS, 'Too many groups');
export type GroupStageConfig = z.infer<typeof groupStageConfigSchema>;

/** `division.settings.groupStage`, or `null` while the division has no (valid) group setup. */
export function readGroupStageConfig(divisionSettings: unknown): GroupStageConfig | null {
  const raw = divisionSettings !== null && typeof divisionSettings === 'object'
    ? (divisionSettings as Record<string, unknown>).groupStage
    : null;
  const parsed = groupStageConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Group-stage brackets, including the ones staff created by hand before groups were automatic. */
export function isGroupBracket(bracket: Record<string, unknown>): boolean {
  const type = String(bracket.type ?? bracket.kind ?? bracket.bracket_type ?? '').toLowerCase();
  return type.includes('group') || String(bracket.name ?? '').toLowerCase().includes('group');
}

/** Stored on `rounds.settings.groupStage` of the groups round. */
export type GroupStageResult = {
  /** Teams of each group, in `groupSlots` order. */
  draw: number[][];
  /** Setup the draw was made for: another one needs a new draw. */
  shape: string;
  /** Staff closed the stage: `winners` and `losers` seed the bracket. */
  closed: boolean;
  bypass: number[];
  winners: number[];
  losers: number[];
};

/** `null` until the groups are drawn. */
export function readGroupStageResult(roundSettings: unknown): GroupStageResult | null {
  const raw = roundSettings !== null && typeof roundSettings === 'object'
    ? (roundSettings as { groupStage?: Partial<GroupStageResult> | null }).groupStage
    : null;
  if (!raw || !Array.isArray(raw.draw)) return null;
  return {
    draw: raw.draw,
    shape: raw.shape ?? '',
    closed: raw.closed === true,
    bypass: raw.bypass ?? [],
    winners: raw.winners ?? [],
    losers: raw.losers ?? [],
  };
}

/** Destination of a place (1-based). Without a losers bracket that place is eliminated. */
export function groupDestination(pool: GroupPool, rank: number, double: boolean): GroupDestination {
  const destination = pool.places[rank - 1] ?? 'out';
  return destination === 'losers' && !double ? 'out' : destination;
}

/** Teams that enter, and how many go to each side of the bracket. */
export function groupStageTotals(config: GroupStageConfig, double: boolean) {
  const totals = { groups: 0, teams: 0, winners: 0, losers: 0 };
  for (const pool of config.pools) {
    totals.groups += pool.groups;
    totals.teams += pool.groups * pool.size;
    for (let rank = 1; rank <= pool.size; rank += 1) {
      const destination = groupDestination(pool, rank, double);
      if (destination !== 'out') totals[destination] += pool.groups;
    }
  }
  return totals;
}

export type GroupSlot = { index: number; name: string; poolIndex: number };

/** Every group in order. Letters go on across pools: Challenger A–D, Contender E–H. */
export function groupSlots(config: GroupStageConfig): GroupSlot[] {
  const slots: GroupSlot[] = [];
  config.pools.forEach((pool, poolIndex) => {
    for (let i = 0; i < pool.groups; i += 1) {
      const letter = String.fromCharCode(65 + slots.length);
      slots.push({
        index: slots.length,
        name: pool.name ? `${pool.name} · Group ${letter}` : `Group ${letter}`,
        poolIndex,
      });
    }
  });
  return slots;
}

/** Splits the seeds between the ones that skip groups and the ones that play them. */
export function splitGroupBypass(seeds: readonly number[], bypass: GroupBypassLike | null | undefined) {
  const count = groupBypassTeamCount(bypass);
  const from = Math.max(1, Math.floor(Number(bypass?.seedFrom ?? 1))) - 1;
  const direct = count > 0 ? seeds.slice(from, from + count) : [];
  const skip = new Set(direct);
  return { bypass: direct, entrants: seeds.filter((id) => !skip.has(id)) };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Teams of each group, in `groupSlots` order. `teams` comes best seed first and teams
 * beyond the configured size stay out. Every pot (one team per group) is spread over the
 * groups, so two teams of the same pot never meet.
 */
export function drawGroups(
  config: Pick<GroupStageConfig, 'pools' | 'draw'>,
  teams: readonly number[],
  random: () => number = Math.random,
): number[][] {
  const groups: number[][] = [];
  let offset = 0;
  for (const pool of config.pools) {
    const field = teams.slice(offset, offset + pool.groups * pool.size);
    offset += pool.groups * pool.size;
    const drawn: number[][] = Array.from({ length: pool.groups }, () => []);
    for (let pot = 0; pot * pool.groups < field.length; pot += 1) {
      const members = field.slice(pot * pool.groups, (pot + 1) * pool.groups);
      const targets = Array.from({ length: pool.groups }, (_, i) => i);
      const order = config.draw === 'pots'
        ? shuffled(targets, random)
        : pot % 2 === 0 ? targets : targets.reverse();
      members.forEach((team, i) => drawn[order[i]!]!.push(team));
    }
    groups.push(...drawn);
  }
  return groups;
}

export type GroupPairing = { matchday: number; home: number; away: number };

/** Round robin (circle method): every pair once, one match per team and matchday. */
export function groupPairings(teams: readonly number[]): GroupPairing[] {
  const ring: Array<number | null> = teams.length % 2 === 0 ? [...teams] : [...teams, null];
  const pairings: GroupPairing[] = [];
  for (let day = 0; day < ring.length - 1; day += 1) {
    for (let i = 0; i < ring.length / 2; i += 1) {
      const a = ring[i];
      const b = ring[ring.length - 1 - i];
      if (a == null || b == null) continue;
      // The fixed team would otherwise always be home.
      const swap = i === 0 && day % 2 === 1;
      pairings.push({ matchday: day + 1, home: swap ? b : a, away: swap ? a : b });
    }
    ring.splice(1, 0, ring.pop()!);
  }
  return pairings;
}

export type GroupMatchResult = {
  home: number;
  away: number;
  /** `null` while the match has no winner. */
  winner: number | null;
  homeMaps?: number | null;
  awayMaps?: number | null;
};

export type GroupRow = {
  teamId: number;
  rank: number;
  played: number;
  wins: number;
  losses: number;
  mapsWon: number;
  mapsLost: number;
  mapDiff: number;
  /** Set shared by the teams nothing separates (only their seed does); `null` otherwise. */
  tie: number | null;
};

/**
 * The one table of a group: matches won, then `tiebreakers` in order. Head-to-head only
 * counts the matches between the teams still tied. What nothing separates follows
 * `manualOrder` and, failing that, the order of `teamIds` (seed) sharing a `tie`.
 */
export function rankGroup(input: {
  teamIds: readonly number[];
  matches: readonly GroupMatchResult[];
  tiebreakers?: readonly GroupTiebreaker[];
  /** Team ids in the order staff decided for a tie. */
  manualOrder?: readonly number[] | null;
}): GroupRow[] {
  const rows = new Map<number, GroupRow>();
  for (const teamId of input.teamIds) {
    rows.set(teamId, {
      teamId, rank: 0, played: 0, wins: 0, losses: 0, mapsWon: 0, mapsLost: 0, mapDiff: 0, tie: null,
    });
  }
  const decided = input.matches.filter((match) =>
    rows.has(match.home) && rows.has(match.away) && (match.winner === match.home || match.winner === match.away));
  for (const match of decided) {
    const add = (teamId: number, won: number, lost: number) => {
      const row = rows.get(teamId)!;
      row.played += 1;
      if (match.winner === teamId) row.wins += 1;
      else row.losses += 1;
      row.mapsWon += won;
      row.mapsLost += lost;
      row.mapDiff = row.mapsWon - row.mapsLost;
    };
    const home = match.homeMaps ?? 0;
    const away = match.awayMaps ?? 0;
    add(match.home, home, away);
    add(match.away, away, home);
  }

  const criteria: Array<(row: GroupRow, among: ReadonlySet<number>) => number> = [
    (row) => row.wins,
    // Only matters while matches are missing: with all of them played it repeats the wins.
    (row) => -row.losses,
    ...(input.tiebreakers ?? DEFAULT_GROUP_TIEBREAKERS).map((tiebreaker) => {
      if (tiebreaker === 'map_diff') return (row: GroupRow) => row.mapDiff;
      if (tiebreaker === 'maps_won') return (row: GroupRow) => row.mapsWon;
      return (row: GroupRow, among: ReadonlySet<number>) => decided.filter((match) =>
        match.winner === row.teamId && among.has(match.home) && among.has(match.away)).length;
    }),
  ];

  const manual = input.manualOrder ?? [];
  let ties = 0;
  const settle = (bucket: GroupRow[], step: number): GroupRow[] => {
    if (bucket.length < 2) return bucket;
    const criterion = criteria[step];
    if (!criterion) {
      if (bucket.every((row) => manual.includes(row.teamId))) {
        return [...bucket].sort((a, b) => manual.indexOf(a.teamId) - manual.indexOf(b.teamId));
      }
      const tie = ties++;
      return bucket.map((row) => ({ ...row, tie }));
    }
    const among = new Set(bucket.map((row) => row.teamId));
    const byValue = new Map<number, GroupRow[]>();
    for (const row of bucket) {
      const value = criterion(row, among);
      byValue.set(value, [...(byValue.get(value) ?? []), row]);
    }
    return [...byValue.entries()]
      .sort(([a], [b]) => b - a)
      .flatMap(([, list]) => settle(list, step + 1));
  };
  return settle([...rows.values()], 0).map((row, index) => ({ ...row, rank: index + 1 }));
}

/** The same table with some tied teams in the order given, to preview a decision. */
export function applyTieOrder<T extends GroupRow>(rows: readonly T[], order: readonly number[]): T[] {
  const slots = rows.flatMap((row, index) => (order.includes(row.teamId) ? [index] : []));
  const next = [...rows];
  slots.forEach((slot, i) => {
    const row = rows.find((candidate) => candidate.teamId === order[i]);
    if (row) next[slot] = { ...row, tie: null, rank: slot + 1 };
  });
  return next;
}

/** Ties staff must solve before closing: the tied teams would go to different places. */
export function blockingGroupTies(pool: GroupPool, rows: readonly GroupRow[], double: boolean): number[][] {
  const sets = new Map<number, GroupRow[]>();
  for (const row of rows) if (row.tie != null) sets.set(row.tie, [...(sets.get(row.tie) ?? []), row]);
  return [...sets.values()]
    .filter((set) => new Set(set.map((row) => groupDestination(pool, row.rank, double))).size > 1)
    .map((set) => set.map((row) => row.teamId));
}

/** Smallest bracket the teams fit in. */
const powerOfTwo = (teams: number) => 2 ** Math.ceil(Math.log2(Math.max(2, teams)));

type Qualified = { teamId: number; group: number; tier: string };

/** Keeps teams of the same group apart in the first round, swapping only within a tier. */
function avoidRematches(list: Qualified[], offset: number, field: number): Qualified[] {
  const out = [...list];
  const size = Math.max(field, powerOfTwo(offset + out.length));
  const rivalOf = (index: number, from = out) => from[size - 1 - (index + offset) - offset];
  const clash = (index: number, from = out) => {
    const rival = rivalOf(index, from);
    return rival !== undefined && rival !== from[index] && rival.group === from[index]!.group;
  };
  const clashes = (from: Qualified[]) => from.filter((_, i) => clash(i, from)).length;
  for (let i = out.length - 1; i >= 0; i -= 1) {
    if (!clash(i)) continue;
    const current = clashes(out);
    // The closest seeds first, so the order changes as little as possible.
    const candidates = out.map((_, j) => j)
      .filter((j) => j !== i && out[j]!.tier === out[i]!.tier)
      .sort((a, b) => Math.abs(a - i) - Math.abs(b - i));
    for (const j of candidates) {
      const swapped = [...out];
      [swapped[i], swapped[j]] = [swapped[j]!, swapped[i]!];
      if (clashes(swapped) >= current) continue;
      out.splice(0, out.length, ...swapped);
      break;
    }
  }
  return out;
}

/**
 * Seeds of both sides of the bracket. Teams that skipped groups go first; the rest follow
 * by category, place, wins, map difference and maps won, then by their previous seed.
 */
export function qualifyFromGroups(input: {
  config: GroupStageConfig;
  /** One table per group, in `groupSlots` order. */
  tables: ReadonlyArray<readonly GroupRow[]>;
  /** Seeds that skipped the group stage, best first. */
  bypass?: readonly number[];
  /** Teams best seed first. */
  seeds: readonly number[];
  double: boolean;
}): { winners: number[]; losers: number[] } {
  const seedOf = new Map(input.seeds.map((id, index) => [id, index]));
  const entries = groupSlots(input.config).flatMap((slot) =>
    (input.tables[slot.index] ?? []).map((row) => ({
      row,
      group: slot.index,
      teamId: row.teamId,
      poolIndex: slot.poolIndex,
      tier: `${slot.poolIndex}:${row.rank}`,
      destination: groupDestination(input.config.pools[slot.poolIndex]!, row.rank, input.double),
    })));
  entries.sort((a, b) =>
    a.poolIndex - b.poolIndex
    || a.row.rank - b.row.rank
    || b.row.wins - a.row.wins
    || b.row.mapDiff - a.row.mapDiff
    || b.row.mapsWon - a.row.mapsWon
    || (seedOf.get(a.teamId) ?? Infinity) - (seedOf.get(b.teamId) ?? Infinity)
    || a.teamId - b.teamId);
  const side = (destination: GroupDestination) => entries.filter((entry) => entry.destination === destination);
  const bypass = [...(input.bypass ?? [])];
  const winners = side('winners');
  const winnersField = powerOfTwo(bypass.length + winners.length);
  return {
    winners: [...bypass, ...avoidRematches(winners, bypass.length, winnersField).map((entry) => entry.teamId)],
    losers: avoidRematches(side('losers'), 0, winnersField / 2).map((entry) => entry.teamId),
  };
}

/**
 * Groups of a round whose matches staff created by hand: every set of teams linked by a
 * match against each other, ordered by their lowest team id.
 */
export function groupsFromMatches(matches: readonly GroupMatchResult[]): number[][] {
  const parent = new Map<number, number>();
  const find = (id: number): number => {
    const up = parent.get(id) ?? id;
    return up === id ? id : find(up);
  };
  for (const { home, away } of matches) {
    for (const id of [home, away]) if (!parent.has(id)) parent.set(id, id);
    const [a, b] = [find(home), find(away)];
    parent.set(Math.max(a, b), Math.min(a, b));
  }
  const groups = new Map<number, number[]>();
  for (const id of [...parent.keys()].sort((a, b) => a - b)) {
    groups.set(find(id), [...(groups.get(find(id)) ?? []), id]);
  }
  return [...groups.values()];
}

/** Staff saves the groups by hand, or draws them again when `groups` is missing. */
export const groupDrawSchema = z.object({
  groups: z.array(z.array(z.number().int().positive()).max(64)).max(MAX_GROUPS).optional(),
});

/** Closes the group stage and seeds the bracket, or opens it again. */
export const finalizeGroupStageSchema = z.object({
  closed: z.boolean().default(true),
  /** Order staff decided for tied teams, by group (bracket id). */
  ties: z.array(z.object({
    bracket_id: z.number().int().positive(),
    team_ids: z.array(z.number().int().positive()).min(2).max(16),
  })).max(MAX_GROUPS).default([]),
  /** Close even though some matches have no result. */
  allowPending: z.boolean().default(false),
});
export type FinalizeGroupStageInput = z.infer<typeof finalizeGroupStageSchema>;

export type GroupTableRow = GroupRow & { destination: GroupDestination };

export type GroupTable = {
  /** `null` for groups deduced from matches created by hand. */
  bracket_id: number | null;
  name: string;
  pool: number;
  matches: number;
  pending: number;
  /** Sets of team ids staff must order before closing. */
  ties: number[][];
  rows: GroupTableRow[];
};

/** `GET rounds/:id/groups`: everything the dashboard needs to run a group stage. */
export type GroupStageView = {
  round_id: number;
  division_id: number | null;
  /** `null` while the division has no group setup. */
  config: GroupStageConfig | null;
  double: boolean;
  /** Final seeds exist: qualifiers are over, or there are none. */
  ready: boolean;
  closed: boolean;
  /** Something was scheduled or played: the draw cannot change anymore. */
  started: boolean;
  /** Teams that play groups, best seed first. */
  entrants: number[];
  bypass: number[];
  groups: GroupTable[];
  /** Seeds of the bracket as the tables stand now (the stored ones once closed). */
  winners: number[];
  losers: number[];
};
