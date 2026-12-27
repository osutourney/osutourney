import type { AutoScheduleBody } from '@osutourney/contracts';
import {
  bracketNodes,
  divisions,
  editions,
  lobbies,
  matches,
  phases,
  players,
  rounds,
  tournaments,
  userAvailabilities,
  type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray, isNotNull, ne, notInArray } from 'drizzle-orm';
import { roundEditionIdSql, roundEditionScope } from './edition-scope.js';
import { DomainError } from '@osutourney/domain-kit';

const DEFAULT_WINDOW_HOURS = 48;
const DEFAULT_STEP_MINUTES = 120;
const DEFAULT_GAP_MINUTES = 120;
const DEFAULT_NEGOTIABLE_WEIGHT = 0.5;
const FREE_QUALIFIER_WINDOW_HOURS = 96;
const FREE_QUALIFIER_STEP_MINUTES = 120;
const MAX_QUAL_LOBBIES = 500;
const BLOCKED_PLAYER = ['rejected', 'banned', 'screened'];

export type AutoScheduleOptions = {
  windowHours: number;
  stepMinutes: number;
  gapMinutes: number;
  negotiableWeight: number;
  overwrite: boolean;
  includePast: boolean;
  dryRun: boolean;
  now: Date;
  /** Absolute window when the host picked calendar days (qualifier generate). */
  windowStart: Date | null;
  windowEnd: Date | null;
};

export type AutoScheduleLobbyRow = {
  lobby_id: number;
  index: number;
  team_ids: number[];
  schedule_at: string | null;
  score?: number;
  changed: boolean;
  created: boolean;
  reason?: string;
};

export type AutoScheduleRoundRow = {
  round_id: number;
  name: string;
  type: string;
  mode: string;
  window_start: string | null;
  window_end: string | null;
  created: number;
  scheduled: number;
  unscheduled: number;
  skipped: number;
  lobbies: AutoScheduleLobbyRow[];
  reason?: string;
};

export type AutoScheduleResult = {
  edition_id: number;
  dry_run: boolean;
  created: number;
  scheduled: number;
  unscheduled: number;
  rounds: AutoScheduleRoundRow[];
};

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function resolveOptions(
  body: AutoScheduleBody | undefined,
  editionSettings: Record<string, unknown>,
  freeQualifier = false,
): AutoScheduleOptions {
  const settings = asObject(editionSettings);
  const portalSettings = asObject(settings.portal_theme ?? settings);
  const nested = asObject(portalSettings.settings);
  const daysHours = typeof body?.days === 'number' ? body.days * 24 : undefined;
  let windowHours = body?.window_hours
    ?? daysHours
    ?? (typeof nested.auto_schedule_window_hours === 'number' ? nested.auto_schedule_window_hours : undefined)
    ?? DEFAULT_WINDOW_HOURS;
  let stepMinutes = body?.step_minutes ?? DEFAULT_STEP_MINUTES;
  // Free qualifier defaults apply only when the host did not pick spacing/window.
  if (freeQualifier) {
    if (body?.step_minutes == null) stepMinutes = FREE_QUALIFIER_STEP_MINUTES;
    if (body?.window_hours == null && body?.days == null && body?.window_start == null) {
      windowHours = FREE_QUALIFIER_WINDOW_HOURS;
    }
  }
  return {
    windowHours: Math.min(Math.max(1, windowHours), 24 * 30),
    stepMinutes: Math.max(1, stepMinutes),
    gapMinutes: Math.max(1, body?.gap_minutes ?? DEFAULT_GAP_MINUTES),
    negotiableWeight: (() => {
      const w = body?.negotiable_weight ?? DEFAULT_NEGOTIABLE_WEIGHT;
      return w > 0 && w <= 1 ? w : DEFAULT_NEGOTIABLE_WEIGHT;
    })(),
    overwrite: Boolean(body?.overwrite),
    includePast: Boolean(body?.include_past),
    dryRun: Boolean(body?.dry_run),
    now: new Date(),
    windowStart: body?.window_start ?? null,
    windowEnd: body?.window_end ?? null,
  };
}

function isQualifiersRound(round: { name: string; settings: unknown }): boolean {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? settings.kind ?? '').toLowerCase();
  const code = String(settings.code ?? '').toLowerCase();
  if (type === 'qualifiers' || code === 'qualifiers') return true;
  return round.name.toLowerCase().includes('qual');
}

function roundMode(round: { name: string; settings: unknown }): 'qualifiers' | 'match' | 'skipped' {
  if (isQualifiersRound(round)) return 'qualifiers';
  const type = String(asObject(round.settings).type ?? '').toLowerCase();
  if (type === 'bracket' || type === 'groups' || type === 'match' || !type) return 'match';
  return 'skipped';
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function uniqueIds(ids: Array<number | null | undefined>): number[] {
  return [...new Set(ids.filter((id): id is number => typeof id === 'number'))];
}

async function resolveGuildId(db: Database, editionId: number): Promise<string | undefined> {
  const [row] = await db.select({ guild_id: tournaments.guild_id })
    .from(editions)
    .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
    .where(eq(editions.id, editionId))
    .limit(1);
  return row?.guild_id;
}

export async function getEditionGuildId(db: Database, editionId: number) {
  return resolveGuildId(db, editionId);
}

type RoundRow = typeof rounds.$inferSelect & { phaseEditionId?: number | null };

async function loadRounds(db: Database, editionId: number, roundId?: number): Promise<RoundRow[]> {
  if (roundId) {
    const [row] = await db.select({
      round: rounds,
      edition_id: roundEditionIdSql,
    }).from(rounds)
      .leftJoin(phases, eq(phases.id, rounds.phase_id))
      .leftJoin(divisions, eq(divisions.id, rounds.division_id))
      .where(and(eq(rounds.id, roundId), roundEditionScope(editionId)))
      .limit(1);
    if (!row) throw DomainError.notFound('Round not found');
    return [{ ...row.round, phaseEditionId: row.edition_id }];
  }
  const rows = await db.select({ round: rounds, edition_id: roundEditionIdSql })
    .from(rounds)
    .leftJoin(phases, eq(phases.id, rounds.phase_id))
    .leftJoin(divisions, eq(divisions.id, rounds.division_id))
    .where(roundEditionScope(editionId))
    .orderBy(asc(rounds.index));
  return rows
    .filter((row) => asObject(row.round.settings).enabled !== false)
    .map((row) => ({ ...row.round, phaseEditionId: row.edition_id }));
}

function memberAvailableAt(
  slots: Array<{ startsAt: Date; endsAt: Date }>,
  at: Date,
): 'available' | 'unavailable' {
  return slots.some((slot) => slot.startsAt <= at && at < slot.endsAt) ? 'available' : 'unavailable';
}

function scoreLobby(
  rosters: Map<number, Array<{ statusAt: (t: Date) => 'available' | 'unavailable' }>>,
  teamIds: number[],
  at: Date,
  negWeight: number,
): number {
  let total = 0;
  for (const teamId of teamIds) {
    const members = rosters.get(teamId) ?? [];
    if (members.length === 0) {
      total += 1;
      continue;
    }
    let weight = 0;
    for (const member of members) {
      const status = member.statusAt(at);
      if (status === 'available') weight += 1;
      // Nest availabilities have no negotiable flag; keep weight hook for Go parity.
      else weight += 0 * negWeight;
    }
    if (weight < Math.ceil(members.length / 2)) return 0;
    total += weight;
  }
  return total;
}

async function loadRosters(
  db: Database,
  editionId: number,
  teamIds: number[],
): Promise<Map<number, Array<{ statusAt: (t: Date) => 'available' | 'unavailable' }>>> {
  const result = new Map<number, Array<{ statusAt: (t: Date) => 'available' | 'unavailable' }>>();
  if (teamIds.length === 0) return result;

  const rosterPlayers = await db.select().from(players).where(and(
    eq(players.edition_id, editionId),
    inArray(players.team_id, teamIds),
    notInArray(players.status, BLOCKED_PLAYER),
  )).orderBy(asc(players.id));

  const byTeam = new Map<number, typeof rosterPlayers>();
  for (const player of rosterPlayers) {
    if (!player.team_id) continue;
    const list = byTeam.get(player.team_id) ?? [];
    list.push(player);
    byTeam.set(player.team_id, list);
  }

  const userIds = uniqueIds(rosterPlayers.map((p) => p.user_id));
  const slots = userIds.length === 0 ? [] : await db.select().from(userAvailabilities)
    .where(and(
      eq(userAvailabilities.edition_id, editionId),
      inArray(userAvailabilities.user_id, userIds),
    ));
  const slotsByUser = new Map<number, Array<{ startsAt: Date; endsAt: Date }>>();
  for (const slot of slots) {
    const list = slotsByUser.get(slot.user_id) ?? [];
    list.push({ startsAt: slot.startsAt, endsAt: slot.endsAt });
    slotsByUser.set(slot.user_id, list);
  }

  for (const teamId of teamIds) {
    const teamPlayers = byTeam.get(teamId) ?? [];
    const starters = teamPlayers.filter((p) => !p.isReserve);
    const members = (starters.length > 0 ? starters : teamPlayers).map((player) => {
      const userSlots = slotsByUser.get(player.user_id) ?? [];
      return {
        statusAt: (t: Date) => memberAvailableAt(userSlots, t),
      };
    });
    result.set(teamId, members);
  }
  return result;
}

function resolveQualifierWindow(
  round: RoundRow,
  opts: AutoScheduleOptions,
): { start: Date; end: Date } {
  if (opts.windowStart && opts.windowEnd) {
    return { start: new Date(opts.windowStart), end: new Date(opts.windowEnd) };
  }
  if (opts.windowStart) {
    const start = new Date(opts.windowStart);
    return { start, end: new Date(start.getTime() + opts.windowHours * 3600_000) };
  }
  if (round.endsAt) {
    const end = new Date(round.endsAt);
    let start = new Date(end.getTime() - opts.windowHours * 3600_000);
    if (round.startsAt && round.startsAt > start) start = new Date(round.startsAt);
    return { start, end };
  }
  // No round dates and no host window → grid from now for windowHours.
  const start = new Date(opts.now);
  return { start, end: new Date(start.getTime() + opts.windowHours * 3600_000) };
}

async function planQualifiers(
  db: Database,
  editionId: number,
  round: RoundRow,
  opts: AutoScheduleOptions,
  rr: AutoScheduleRoundRow,
): Promise<void> {
  const { start, end } = resolveQualifierWindow(round, opts);
  if (!(end > start)) {
    rr.mode = 'skipped';
    rr.reason = 'invalid_schedule_window';
    return;
  }
  rr.window_start = iso(start);
  rr.window_end = iso(end);

  // Persist dates when the host supplied the window so later tools see a real range.
  if ((!round.startsAt || !round.endsAt) && (opts.windowStart || opts.windowEnd || !round.endsAt)) {
    await db.update(rounds).set({
      startsAt: round.startsAt ?? start,
      endsAt: round.endsAt ?? end,
      updatedAt: new Date(),
    }).where(eq(rounds.id, round.id));
  }

  const existing = await db.select().from(lobbies).where(and(
    eq(lobbies.round_id, round.id),
    isNotNull(lobbies.scheduledAt),
  ));
  const bySchedule = new Map<number, typeof existing[number]>();
  for (const lobby of existing) {
    if (lobby.scheduledAt) bySchedule.set(lobby.scheduledAt.getTime(), lobby);
  }

  const editionLobbies = await db.select({ name: lobbies.name }).from(lobbies)
    .where(eq(lobbies.edition_id, editionId));
  let nextIndex = editionLobbies.length + 1;
  const settings = asObject(round.settings);
  const maxTeams = typeof settings.teamsPerLobby === 'number' && settings.teamsPerLobby >= 2
    ? settings.teamsPerLobby
    : 2;

  let n = 0;
  const stepMs = opts.stepMinutes * 60_000;
  for (let t = start.getTime(); t < end.getTime(); t += stepMs) {
    const at = new Date(t);
    if (!opts.includePast && at < opts.now) continue;
    if (++n > MAX_QUAL_LOBBIES) break;
    const existingLobby = bySchedule.get(t);
    if (existingLobby) {
      rr.lobbies.push({
        lobby_id: existingLobby.id,
        index: nextIndex,
        team_ids: [],
        schedule_at: iso(existingLobby.scheduledAt),
        changed: false,
        created: false,
      });
      continue;
    }
    const out: AutoScheduleLobbyRow = {
      lobby_id: 0,
      index: nextIndex,
      team_ids: [],
      schedule_at: iso(at),
      changed: true,
      created: true,
    };
    if (!opts.dryRun) {
      const [created] = await db.insert(lobbies).values({
        edition_id: editionId,
        round_id: round.id,
        name: `${round.name} · ${at.toISOString().slice(0, 16).replace('T', ' ')}`,
        status: 'open',
        scheduledAt: at,
        settings: {
          max_teams: maxTeams,
          mode: 'async',
          auto_schedule: { source: 'qualifiers_grid', at: at.toISOString() },
        },
      }).returning();
      if (created) {
        out.lobby_id = created.id;
        nextIndex += 1;
      }
    }
    rr.created += 1;
    rr.lobbies.push(out);
  }
  rr.scheduled = rr.lobbies.length;
}

async function planMatches(
  db: Database,
  editionId: number,
  round: RoundRow,
  opts: AutoScheduleOptions,
  rr: AutoScheduleRoundRow,
): Promise<void> {
  if (!round.endsAt) {
    rr.mode = 'skipped';
    rr.reason = 'missing_end_date';
    return;
  }
  const end = new Date(round.endsAt);
  const winStart = new Date(end.getTime() - opts.windowHours * 3600_000);
  rr.window_start = iso(winStart);
  rr.window_end = iso(end);
  const stepMs = opts.stepMinutes * 60_000;
  const gapMs = opts.gapMinutes * 60_000;

  const roundLobbies = await db.select().from(lobbies).where(and(
    eq(lobbies.round_id, round.id),
    ne(lobbies.status, 'closed'),
  )).orderBy(asc(lobbies.createdAt));

  const matchRows = await db.select().from(matches).where(eq(matches.round_id, round.id));
  const matchByLobby = new Map(matchRows.filter((m) => m.lobby_id).map((m) => [m.lobby_id!, m]));
  const nodeIds = uniqueIds(matchRows.map((m) => m.bracket_node_id));
  const nodes = nodeIds.length === 0 ? [] : await db.select().from(bracketNodes).where(inArray(bracketNodes.id, nodeIds));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  type PlanItem = {
    lobby: typeof roundLobbies[number];
    teamIds: number[];
    cands: Array<{ at: Date; score: number }>;
  };

  const plan: PlanItem[] = [];
  const planned = new Set<number>();

  for (const lobby of roundLobbies) {
    if (lobby.scheduledAt && !opts.overwrite) continue;
    const match = matchByLobby.get(lobby.id);
    const settings = asObject(lobby.settings);
    let teamIds = uniqueIds([
      match?.home_team_id,
      match?.away_team_id,
      typeof settings.home_team_id === 'number' ? settings.home_team_id : undefined,
      typeof settings.away_team_id === 'number' ? settings.away_team_id : undefined,
      ...(Array.isArray(settings.team_ids) ? settings.team_ids as number[] : []),
    ]);
    if (teamIds.length < 2 && match?.bracket_node_id) {
      const node = nodeById.get(match.bracket_node_id);
      const state = asObject(node?.state);
      teamIds = uniqueIds([
        typeof state.home_team_id === 'number' ? state.home_team_id : undefined,
        typeof state.away_team_id === 'number' ? state.away_team_id : undefined,
        typeof state.blue_team_id === 'number' ? state.blue_team_id : undefined,
        typeof state.red_team_id === 'number' ? state.red_team_id : undefined,
      ]);
    }
    if (teamIds.length < 2) {
      rr.skipped += 1;
      rr.lobbies.push({
        lobby_id: lobby.id,
        index: 0,
        team_ids: teamIds,
        schedule_at: iso(lobby.scheduledAt),
        changed: false,
        created: false,
        reason: 'needs_two_teams',
      });
      continue;
    }
    plan.push({ lobby, teamIds, cands: [] });
    planned.add(lobby.id);
  }
  if (plan.length === 0) return;

  const occupied = new Map<number, Date[]>();
  const others = await db.select().from(lobbies).where(and(
    eq(lobbies.edition_id, editionId),
    isNotNull(lobbies.scheduledAt),
    ne(lobbies.status, 'closed'),
  ));
  for (const lobby of others) {
    if (planned.has(lobby.id) || !lobby.scheduledAt) continue;
    const match = matchByLobby.get(lobby.id);
    const settings = asObject(lobby.settings);
    const ids = uniqueIds([
      match?.home_team_id,
      match?.away_team_id,
      // Bracket lobbies of other rounds keep their teams here.
      typeof settings.home_team_id === 'number' ? settings.home_team_id : undefined,
      typeof settings.away_team_id === 'number' ? settings.away_team_id : undefined,
      ...(Array.isArray(settings.team_ids) ? settings.team_ids as number[] : []),
    ]);
    for (const id of ids) {
      const list = occupied.get(id) ?? [];
      list.push(lobby.scheduledAt);
      occupied.set(id, list);
    }
  }

  const allTeams = uniqueIds(plan.flatMap((p) => p.teamIds));
  const rosters = await loadRosters(db, editionId, allTeams);

  const grid: Date[] = [];
  for (let t = winStart.getTime(); t + gapMs <= end.getTime(); t += stepMs) {
    const at = new Date(t);
    if (!opts.includePast && at < opts.now) continue;
    grid.push(at);
  }

  for (const item of plan) {
    for (const at of grid) {
      const score = scoreLobby(rosters, item.teamIds, at, opts.negotiableWeight);
      if (score > 0) item.cands.push({ at, score });
    }
  }
  plan.sort((a, b) => a.cands.length - b.cands.length);

  const free = (teamIds: number[], at: Date) => {
    for (const id of teamIds) {
      for (const other of occupied.get(id) ?? []) {
        if (Math.abs(at.getTime() - other.getTime()) < gapMs) return false;
      }
    }
    return true;
  };

  for (const item of plan) {
    let best: { at: Date; score: number } | undefined;
    for (const cand of item.cands) {
      if (!free(item.teamIds, cand.at)) continue;
      if (!best || cand.score > best.score || (cand.score === best.score && cand.at < best.at)) {
        best = cand;
      }
    }
    if (!best) {
      rr.unscheduled += 1;
      rr.lobbies.push({
        lobby_id: item.lobby.id,
        index: 0,
        team_ids: item.teamIds,
        schedule_at: null,
        score: 0,
        changed: Boolean(item.lobby.scheduledAt),
        created: false,
        reason: 'no_feasible_slot',
      });
      if (!opts.dryRun && item.lobby.scheduledAt) {
        await db.update(lobbies).set({
          scheduledAt: null,
          settings: {
            ...asObject(item.lobby.settings),
            auto_schedule: { source: 'availability', cleared: true },
          },
          updatedAt: new Date(),
        }).where(eq(lobbies.id, item.lobby.id));
        if (matchByLobby.has(item.lobby.id)) {
          await db.update(matches).set({ scheduledAt: null, updatedAt: new Date() })
            .where(eq(matches.lobby_id, item.lobby.id));
        }
      }
      continue;
    }

    const changed = !item.lobby.scheduledAt
      || item.lobby.scheduledAt.getTime() !== best.at.getTime();
    rr.scheduled += 1;
    rr.lobbies.push({
      lobby_id: item.lobby.id,
      index: 0,
      team_ids: item.teamIds,
      schedule_at: iso(best.at),
      score: best.score,
      changed,
      created: false,
    });
    for (const id of item.teamIds) {
      const list = occupied.get(id) ?? [];
      list.push(best.at);
      occupied.set(id, list);
    }
    if (changed && !opts.dryRun) {
      await db.update(lobbies).set({
        scheduledAt: best.at,
        status: 'scheduled',
        settings: {
          ...asObject(item.lobby.settings),
          auto_schedule: {
            source: 'availability',
            score: best.score,
            at: best.at.toISOString(),
            run_at: opts.now.toISOString(),
          },
        },
        updatedAt: new Date(),
      }).where(eq(lobbies.id, item.lobby.id));
      if (matchByLobby.has(item.lobby.id)) {
        await db.update(matches).set({
          scheduledAt: best.at,
          updatedAt: new Date(),
        }).where(eq(matches.lobby_id, item.lobby.id));
      }
    }
  }
}

async function runRound(
  db: Database,
  editionId: number,
  round: RoundRow,
  opts: AutoScheduleOptions,
  forceMode?: 'qualifiers',
): Promise<AutoScheduleRoundRow> {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? settings.kind ?? 'match');
  const rr: AutoScheduleRoundRow = {
    round_id: round.id,
    name: round.name,
    type,
    mode: forceMode ?? roundMode(round),
    window_start: null,
    window_end: null,
    created: 0,
    scheduled: 0,
    unscheduled: 0,
    skipped: 0,
    lobbies: [],
  };
  const status = String(settings.status ?? '');
  if (status === 'finished' || status === 'completed') {
    rr.mode = 'skipped';
    rr.reason = 'round_finished';
    return rr;
  }
  if (forceMode === 'qualifiers' || rr.mode === 'qualifiers') {
    rr.mode = 'qualifiers';
    await planQualifiers(db, editionId, round, opts, rr);
    return rr;
  }
  if (rr.mode === 'match') {
    await planMatches(db, editionId, round, opts, rr);
    return rr;
  }
  rr.mode = 'skipped';
  rr.reason = 'unsupported_round_type';
  return rr;
}

export async function runAutoSchedule(
  db: Database,
  editionId: number,
  body?: AutoScheduleBody,
  opts?: { freeQualifier?: boolean; roundId?: number },
): Promise<AutoScheduleResult> {
  const [edition] = await db.select().from(editions).where(eq(editions.id, editionId)).limit(1);
  if (!edition) throw DomainError.notFound('Edition not found');

  const roundId = opts?.roundId ?? body?.round_id;
  if (opts?.freeQualifier) {
    if (!roundId) throw DomainError.invalid('round_id is required for qualifier lobby generation');
    const roundsToRun = await loadRounds(db, editionId, roundId);
    const round = roundsToRun[0]!;
    if (!isQualifiersRound(round)) throw DomainError.invalid('errors.not_qualifiers_round');
    const options = resolveOptions(body, asObject(edition.settings), true);
    const rr = await runRound(db, editionId, round, options, 'qualifiers');
    return {
      edition_id: editionId,
      dry_run: options.dryRun,
      created: rr.created,
      scheduled: rr.scheduled,
      unscheduled: rr.unscheduled,
      rounds: [rr],
    };
  }

  const options = resolveOptions(body, asObject(edition.settings), false);
  const roundsToRun = await loadRounds(db, editionId, roundId);
  const result: AutoScheduleResult = {
    edition_id: editionId,
    dry_run: options.dryRun,
    created: 0,
    scheduled: 0,
    unscheduled: 0,
    rounds: [],
  };
  for (const round of roundsToRun) {
    const rr = await runRound(db, editionId, round, options);
    result.created += rr.created;
    result.scheduled += rr.scheduled;
    result.unscheduled += rr.unscheduled;
    result.rounds.push(rr);
  }
  return result;
}
