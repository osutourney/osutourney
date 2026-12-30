/** What the team sheets, workspaces and schedule requests do, end to end. Needs a real Postgres. */
import { productSources } from '@osutourney/wiring';
import { createDb, type Database } from '@osutourney/database';
import { bracketNodes, brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { createProductStore, ProductService, TeamAccessService } from '@osutourney/product';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

/** Timestamps and random tokens change on every run. */
function stable(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value ?? null, (key, entry) => {
    if (key === 'franchise_id') return '<franchise>';
    if (typeof entry !== 'string') return entry;
    if (/(At|_at)$/.test(key) && /^\d{4}-/.test(entry) && !/^203[0-9]-/.test(entry)) return '<now>';
    if (key === 'token') return '<token>';
    if (key === 'slug') return entry.replace(/-[0-9a-f]{6}$/, '-<random>');
    return entry;
  }));
}

/** The result, or the message of the refusal. */
async function outcome(work: () => unknown) {
  try {
    return { ok: stable(await work()) };
  } catch (error) {
    return { refused: (error as Error).message };
  }
}

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, domain_events restart identity cascade`);
  await db.insert(users).values([
    { osuId: '11', username: 'captain', discordId: 'd1', avatarUrl: 'a1' },
    { osuId: '22', username: 'mate', discordId: 'd2' },
    { osuId: '33', username: 'free', discordId: 'd3' },
    { osuId: '44', username: 'outsider', discordId: 'd4' },
    { osuId: '55', username: 'rival', discordId: 'd5' },
  ]);
  await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values({
    tournament_id: 1, index: 1, name: 'First', status: 'registration', teamFormationMode: 'players',
    teamSize: 2, teamRoster: 3, gamemode: 'osu',
  });
  await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
  await db.insert(rounds).values([
    { division_id: 1, index: 1, name: 'Qualifiers', settings: { type: 'qualifiers' } },
    { division_id: 1, index: 2, name: 'Finals', settings: { enabled: false } },
  ]);
  await db.insert(teams).values([
    { edition_id: 1, name: 'Red', captain_id: 1 },
    { edition_id: 1, name: 'Blue', captain_id: 5 },
  ]);
  await db.insert(players).values([
    { edition_id: 1, user_id: 1, team_id: 1 },
    { edition_id: 1, user_id: 2, team_id: 1 },
    { edition_id: 1, user_id: 3 },
    { edition_id: 1, user_id: 5, team_id: 2 },
  ]);
  await db.insert(mappools).values([
    { edition_id: 1, round_id: 1, name: 'Qualifier pool', published: true },
    { edition_id: 1, round_id: 2, name: 'Finals pool' },
  ]);
  await db.insert(beatmaps).values([
    { mappool_id: 1, osuBeatmapId: 500, slot: 'NM1', index: 0, title: 'One', artist: 'A' },
    { mappool_id: 1, osuBeatmapId: 501, slot: 'HD1', index: 1 },
    { mappool_id: 2, osuBeatmapId: 600, slot: 'NM1', index: 0, title: 'Secret' },
  ]);
  await db.insert(brackets).values({ division_id: 1, name: 'Main', type: 'single_elimination' });
  await db.insert(lobbies).values([
    { edition_id: 1, round_id: 1, name: 'Q1', status: 'scheduled', settings: { max_teams: 1 } },
    { edition_id: 1, round_id: 1, name: 'Q2', status: 'scheduled', settings: {} },
  ]);
  await db.insert(bracketNodes).values({
    bracket_id: 1, round_id: 1, index: 0, state: { home_team_id: 1, away_team_id: 2 },
  });
  await db.insert(lobbies).values({
    edition_id: 1, round_id: 1, name: 'M1', status: 'scheduled', settings: { bracket_node_id: 1 },
  });
  await db.insert(matches).values({ edition_id: 1, round_id: 1, lobby_id: 3, bracket_node_id: 1 });
}

describe.skipIf(!url)('team sheets and schedule (real Postgres)', () => {
  let db: Database;
  const audit = vi.fn(async () => {});
  const notify = vi.fn(async () => {});
  const service = () => new ProductService(createProductStore({ dbRead: db, dbWrite: db }), audit, notify, 'https://site.test/', productSources);

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    notify.mockClear();
  });

  it('edition workspace, its sheets and what they hide', async () => {
    const product = service();
    const ensured = await product.ensureEditionTeamWorkspace(1, 1);
    expect(stable(ensured)).toMatchSnapshot('ensure');
    expect(await outcome(() => product.ensureEditionTeamWorkspace(1, 4))).toMatchSnapshot('outsider');
    expect(await outcome(() => product.listTeamSheets(1))).toMatchSnapshot('sheets');
    expect(await outcome(() => product.viewTeamSheet(ensured.sheet.id))).toMatchSnapshot('view');
    expect(await outcome(() => product.listEditionSheets(1))).toMatchSnapshot('edition sheets');
    expect(await outcome(() => product.getWorkspaceByTeam(1))).toMatchSnapshot('by team');
    expect(await outcome(() => product.listMyWorkspaces(2))).toMatchSnapshot('mine');
  });

  it('round maps, lineups and imported scores', async () => {
    const product = service();
    const { workspace } = await product.ensureEditionTeamWorkspace(1, 1);
    expect(await outcome(() => product.bulkAddRoundBeatmaps(workspace.id, 1, [1, 2])))
      .toMatchSnapshot('add published');
    expect(await outcome(() => product.bulkAddRoundBeatmaps(workspace.id, 1, [3])))
      .toMatchSnapshot('add hidden');
    expect(await outcome(() => product.listRounds(workspace.id))).toMatchSnapshot('rounds');
    const sheet = await product.ensureTeamSheet(1, 'practice');
    expect(await outcome(() => product.ensureTeamSheetFromRound(1, 1))).toMatchSnapshot('from round');
    expect(await outcome(() => product.importTeamSheetScores(sheet.id, {
      payload: {
        match: { id: 9 },
        games: [{ id: 1, beatmap_id: 500, scores: [{ user_id: '11', score: 900 }, { user_id: '44', score: 1 }] },
          { id: 2, beatmap_id: 600, scores: [{ user_id: '22', score: 800 }] }],
      },
    }))).toMatchSnapshot('import');
    expect(await outcome(() => product.generateLineups(sheet.id, {}))).toMatchSnapshot('lineups');
  });

  it('invites, links and captaincy follow the roster rules', async () => {
    const product = service();
    const { workspace } = await product.ensureEditionTeamWorkspace(1, 1);
    const id = workspace.id;
    expect(await outcome(() => product.createInvite(id, { discord_id: 'd3', invited_by: 1 }))).toMatchSnapshot('invite');
    expect(stable(notify.mock.calls)).toMatchSnapshot('notice');
    expect(await outcome(() => product.listInvites(id))).toMatchSnapshot('invites');
    expect(await outcome(() => product.acceptInvite(id, 3))).toMatchSnapshot('accept');
    expect(await outcome(() => product.removeMember(id, 3))).toMatchSnapshot('remove player');
    expect(await outcome(() => product.transferCaptain(1, 4))).toMatchSnapshot('captain outsider');
    expect(await outcome(() => product.transferCaptain(1, 2))).toMatchSnapshot('captain mate');
    const { token } = await product.createWorkspaceJoinLink(id);
    expect(await outcome(() => product.acceptWorkspaceOpenToken(token, 5))).toMatchSnapshot('rival joins');
    expect(await outcome(() => product.acceptWorkspaceOpenToken(token, 4))).toMatchSnapshot('unregistered joins');
    const roster = await db.select({ user: players.user_id, team: players.team_id }).from(players).orderBy(asc(players.id));
    expect(roster).toMatchSnapshot('roster');
    expect(await outcome(() => new TeamAccessService(createProductStore({ dbRead: db, dbWrite: db }), productSources)
      .levelOf({ kind: 'team', id: 1 }, 2))).toMatchSnapshot('level');
  });

  it('qualifier lobbies and match time proposals', async () => {
    const product = service();
    const join = (lobby_id: number, user_id: number) => outcome(() => product.joinQualifierLobbyDirect({ edition_id: 1, lobby_id, user_id }));
    expect(await join(1, 1)).toMatchSnapshot('red joins');
    expect(await join(1, 5)).toMatchSnapshot('full');
    expect(await join(2, 1)).toMatchSnapshot('twice');
    expect(await join(3, 5)).toMatchSnapshot('bracket lobby');
    expect(await join(2, 3)).toMatchSnapshot('no team');
    expect(await outcome(() => product.switchQualifierLobbyDirect({ edition_id: 1, lobby_id: 2, user_id: 1 }))).toMatchSnapshot('switch');

    const at = '2031-05-01T18:00:00.000Z';
    expect(await outcome(() => product.createScheduleRequest({
      edition_id: 1, requested_by: 1, kind: 'bracket_propose_time', payload: { schedule_at: at },
    } as never))).toMatchSnapshot('proposal');
    expect(await outcome(() => product.listScheduleRequestsForUser(1, 5))).toMatchSnapshot('seen by rival');
    expect(await outcome(() => product.listScheduleRequestsForUser(1, 4))).toMatchSnapshot('seen by outsider');
    expect(await outcome(() => product.peerAcceptScheduleRequest(1, 2))).toMatchSnapshot('not captain');
    expect(await outcome(() => product.peerAcceptScheduleRequest(1, 5))).toMatchSnapshot('accepted');
    expect(await outcome(() => product.approveScheduleRequest(1, {}))).toMatchSnapshot('approved');
    expect(stable(await db.select().from(lobbies).orderBy(asc(lobbies.id)))).toMatchSnapshot('lobbies');
    expect(stable(await db.select().from(matches))).toMatchSnapshot('matches');
    expect(await outcome(() => product.createScheduleRequest({
      edition_id: 1, requested_by: 5, kind: 'qualifier_propose_lobby', payload: { schedule_at: at },
    } as never))).toMatchSnapshot('new lobby request');
    expect(await outcome(() => product.approveScheduleRequest(2, {}))).toMatchSnapshot('new lobby');
  });

  it('team calendar and standalone workspaces', async () => {
    const product = service();
    await product.upsertWeekly({ user_id: 1, timezone: 'UTC', weekly: [{ day: 1, start: '18:00', end: '20:00', status: 'available' }] } as never);
    expect(await outcome(() => product.teamCalendar({ team_id: 1, from: '2031-05-05', to: '2031-05-06' }))).toMatchSnapshot('calendar');
    const made = await outcome(() => product.createStandaloneWorkspace(4, { name: 'Solo', team_size: 1, team_roster: 2, win_condition: 'score_v2' } as never));
    expect(made).toMatchSnapshot('standalone');
    expect(await outcome(() => product.listMyWorkspaces(4))).toMatchSnapshot('standalone listed');
  });
});
