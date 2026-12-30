/**
 * Characterization of the tournament flows against a real Postgres: every row they leave
 * behind is snapshotted, so a restructuring that changes behaviour shows up as a diff.
 * Opt in with TEST_DATABASE_URL (a migrated database whose name ends in `_test`; it is wiped).
 */
import { createDb, type Database } from '@osutourney/database';
import { bracketNodes, brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { userAvailabilities } from '@osutourney/database/product';
import { players, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { asc, eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAutoSchedule, createCompetitionStore, finalizeGroupStage, getGroupStage, setGroupDraw, getMatchCorrections, finalizeQualifierRound, ensureDivisionRounds, refreshEditionCompetition, runCompetitionAutomation } from '@osutourney/competition';
import { competitionSources } from '@osutourney/wiring';

const url = process.env.TEST_DATABASE_URL;
const NOW = new Date('2026-06-10T12:00:00.000Z');
const day = (offset: number, hour = 12) => new Date(Date.UTC(2026, 5, 10 + offset, hour));

describe.skipIf(!url)('tournament flows (real Postgres)', () => {
  let db: Database;
  let store: ReturnType<typeof createCompetitionStore>;
  let audits: unknown[] = [];
  const audit = async (entry: unknown) => { audits.push(entry); };

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    store ??= createCompetitionStore(db, competitionSources);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.execute(sql`alter sequence franchise_id_seq restart`);
    audits = [];
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => { vi.useRealTimers(); });

  async function seed(input: {
    codes: string[]; teams: number; division?: Record<string, unknown>; structure?: Record<string, unknown>;
  }) {
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({
      tournament_id: 1, index: 1, name: 'First', status: 'active', teamSize: 1,
      settings: { structure: input.structure ?? {} },
    });
    await db.insert(divisions).values({
      edition_id: 1, name: 'Open', slug: 'open',
      settings: { enabledRoundCodes: input.codes, ...input.division },
    });
    for (let n = 1; n <= input.teams; n += 1) await addTeam(n);
    await ensureDivisionRounds(store, store, audit, 1);
  }

  async function addTeam(n: number) {
    await db.insert(users).values({ osuId: String(1000 + n), username: `player${n}` });
    await db.insert(teams).values({ edition_id: 1, division_id: 1, name: `Team ${n}`, seed: n });
    await db.insert(players).values({
      edition_id: 1, user_id: n, team_id: n, status: 'registered', joinedAt: NOW,
    });
  }

  /** Round `position` starts `position - started` days from now and lasts a day. */
  async function dateRounds(started: number) {
    const rows = await db.select().from(rounds).orderBy(asc(rounds.index));
    for (const [position, row] of rows.entries()) {
      const offset = position - started;
      await db.update(rounds).set({ startsAt: day(offset), endsAt: day(offset + 1) }).where(eq(rounds.id, row.id));
    }
  }

  const refresh = () => refreshEditionCompetition(store, store, audit, 1, NOW);

  async function win(matchId: number, winner: 'home' | 'away' = 'home') {
    const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
    const winnerId = winner === 'home' ? match!.home_team_id : match!.away_team_id;
    await db.update(matches).set({
      status: 'completed',
      winner_team_id: winnerId,
      result: { home_score: winner === 'home' ? 3 : 1, away_score: winner === 'home' ? 1 : 3 },
    }).where(eq(matches.id, matchId));
  }

  /** Every row, without the columns the database stamps on its own. */
  async function state() {
    const clean = (value: unknown): unknown => {
      if (value instanceof Date) return value.toISOString();
      if (Array.isArray(value)) return value.map(clean);
      if (value === null || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value)
        .filter(([key, entry]) => !['createdAt', 'updatedAt'].includes(key) && entry !== null)
        .map(([key, entry]) => [key, clean(entry)]));
    };
    return clean({
      rounds: await db.select().from(rounds).orderBy(asc(rounds.id)),
      brackets: await db.select().from(brackets).orderBy(asc(brackets.id)),
      nodes: await db.select().from(bracketNodes).orderBy(asc(bracketNodes.id)),
      lobbies: await db.select().from(lobbies).orderBy(asc(lobbies.id)),
      matches: await db.select().from(matches).orderBy(asc(matches.id)),
    });
  }

  const failure = (work: Promise<unknown>) => work.then(
    () => 'resolved',
    (error: { message: string; code?: string }) => ({ message: error.message, code: error.code }),
  );

  it('single elimination: builds, re-seeds while untouched and locks corrections', async () => {
    await seed({ codes: ['qf', 'sf', 'f'], teams: 5, structure: { pace: 'live' } });
    await refresh();
    expect(await state()).toMatchSnapshot('before any round starts');
    await dateRounds(0);
    await refresh();
    expect(await state()).toMatchSnapshot('first round started');
    await addTeam(6);
    await refresh();
    expect(await state()).toMatchSnapshot('re-seeded with a sixth team');

    const playable = (await db.select().from(matches).orderBy(asc(matches.id)))
      .filter((match) => match.home_team_id && match.away_team_id);
    await win(playable[0]!.id);
    const open = await getMatchCorrections(store, playable[0]!.id);
    const [node] = await db.select().from(bracketNodes).where(eq(bracketNodes.id, playable[0]!.bracket_node_id!));
    await db.update(matches).set({ status: 'ongoing' }).where(eq(matches.bracket_node_id, node!.next_node_id!));
    expect({ open, locked: await getMatchCorrections(store, playable[0]!.id) }).toMatchSnapshot('corrections');
    await addTeam(7);
    await refresh();
    expect(await state()).toMatchSnapshot('frozen once a match was played');
    expect(audits).toMatchSnapshot('audit');
  });

  it('double elimination: losers rounds copy their stage and get lobbies per side', async () => {
    await seed({
      codes: ['qf', 'sf', 'f', 'gf'], teams: 8,
      division: { bracketType: 'double', grandFinalReset: true },
    });
    const [first] = await db.select().from(rounds).orderBy(asc(rounds.index)).limit(1);
    await db.update(rounds).set({ settings: { ...(first!.settings as object), mappool_id: 7 } })
      .where(eq(rounds.id, first!.id));
    await dateRounds(0);
    await runCompetitionAutomation(store, store, audit, NOW);
    expect(await state()).toMatchSnapshot('built');
    await runCompetitionAutomation(store, store, audit, NOW);
    expect(await state()).toMatchSnapshot('second pass is idempotent');
    expect(audits).toMatchSnapshot('audit');
  });

  it('qualifiers: lobby grid, final standings and the bracket they seed', async () => {
    await seed({ codes: ['qualifiers', 'sf', 'f'], teams: 6 });
    const [qualifiers] = await db.select().from(rounds).orderBy(asc(rounds.index)).limit(1);
    const grid = await runAutoSchedule(store, 1, {
      round_id: qualifiers!.id, window_start: day(1), window_end: day(1, 18),
    }, { freeQualifier: true });
    expect(grid).toMatchSnapshot('grid');
    await dateRounds(1);
    await refresh();

    const scores = [500, 900, 100, 700, 300];
    await db.update(lobbies).set({
      status: 'closed',
      settings: {
        qualifier_maps: [{ slot: 'NM1', scores: scores.map((score, i) => ({ osuId: String(1001 + i), score })) }],
      },
    }).where(eq(lobbies.id, grid.rounds[0]!.lobbies[0]!.lobby_id));
    await refresh();
    expect(await state()).toMatchSnapshot('provisional standings');
    await finalizeQualifierRound(store, store, audit, qualifiers!.id, { closed: true }, '1');
    await refresh();
    expect(await state()).toMatchSnapshot('closed and seeded');
    await finalizeQualifierRound(store, store, audit, qualifiers!.id, { closed: false }, '1');
    await refresh();
    expect(await state()).toMatchSnapshot('reopened');
    expect(audits).toMatchSnapshot('audit');
  });

  it('group stage: draw, manual redraw, close, seed and reopen', async () => {
    await seed({
      codes: ['groups', 'sf', 'f'], teams: 6,
      division: { groupStage: { pools: [{ groups: 2, size: 3, places: ['winners', 'winners'] }] } },
    });
    await dateRounds(0);
    await refresh();
    expect(await state()).toMatchSnapshot('drawn');
    const [groups] = await db.select().from(rounds).orderBy(asc(rounds.index)).limit(1);
    await setGroupDraw(store, audit, groups!.id, { groups: [[1, 2, 3], [4, 5, 6]] }, '1');
    expect(await getGroupStage(store, groups!.id)).toMatchSnapshot('redrawn view');

    const close = { closed: true, ties: [], allowPending: false };
    const pending = await failure(finalizeGroupStage(store, audit, groups!.id, close, '1'));
    const groupMatches = (await db.select().from(matches).orderBy(asc(matches.id)))
      .filter((match) => match.round_id === groups!.id);
    for (const match of groupMatches) await win(match.id, match.home_team_id! < match.away_team_id! ? 'home' : 'away');
    const startedRedraw = await failure(setGroupDraw(store, audit, groups!.id, {}, '1'));
    expect({ pending, startedRedraw }).toMatchSnapshot('rejections');
    await finalizeGroupStage(store, audit, groups!.id, close, '1');
    await refresh();
    expect(await getGroupStage(store, groups!.id)).toMatchSnapshot('closed view');
    expect(await state()).toMatchSnapshot('closed and seeded');
    await finalizeGroupStage(store, audit, groups!.id, { closed: false, ties: [], allowPending: false }, '1');
    await refresh();
    expect(await state()).toMatchSnapshot('reopened');
    expect(audits).toMatchSnapshot('audit');
  });

  it('auto-schedule: picks slots from availability and clears unfeasible ones', async () => {
    await seed({ codes: ['sf', 'f'], teams: 4, structure: { pace: 'live' } });
    const rows = await db.select().from(rounds).orderBy(asc(rounds.index));
    await db.update(rounds).set({ startsAt: day(0), endsAt: day(2) }).where(eq(rounds.id, rows[0]!.id));
    await refresh();
    for (const userId of [1, 4, 2]) {
      await db.insert(userAvailabilities).values({
        edition_id: 1, user_id: userId, startsAt: day(1, 10), endsAt: day(1, 20),
      });
    }
    expect(await runAutoSchedule(store, 1, { dry_run: true })).toMatchSnapshot('dry run');
    expect(await runAutoSchedule(store, 1)).toMatchSnapshot('applied');
    expect(await state()).toMatchSnapshot('scheduled rows');
    await db.delete(userAvailabilities);
    expect(await runAutoSchedule(store, 1, { overwrite: true })).toMatchSnapshot('cleared');
    expect(await state()).toMatchSnapshot('cleared rows');
  });

  it('format change: untouched rounds of the old format are removed', async () => {
    await seed({ codes: ['qualifiers', 'qf', 'sf', 'f'], teams: 4 });
    await refresh();
    await db.update(divisions).set({ settings: { enabledRoundCodes: ['sf', 'f'] } });
    const result = await ensureDivisionRounds(store, store, audit, 1);
    await refresh();
    expect({ result, state: await state(), audits }).toMatchSnapshot();
  });

  it('missing rows are reported as not found', async () => {
    expect({
      corrections: await failure(getMatchCorrections(store, 999)),
      schedule: await failure(runAutoSchedule(store, 999)),
      rounds: await failure(ensureDivisionRounds(store, store, audit, 999)),
      groups: await failure(getGroupStage(store, 999)),
      qualifier: await failure(finalizeQualifierRound(store, store, audit, 999, { closed: true })),
    }).toMatchSnapshot();
  });
});
