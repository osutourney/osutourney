/** What every slash command answers, end to end. Needs a real Postgres. */
import { discordBotSources } from '@osutourney/wiring';
import { createCommunityStore, FollowService } from '@osutourney/community';
import { createDb, type Database } from '@osutourney/database';
import { auditLogs } from '@osutourney/database/audit';
import { entitlements } from '@osutourney/database/billing';
import { bracketNodes, brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions, phases } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { scheduleRequests } from '@osutourney/database/product';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { DiscordBotService, implementedBotCommandPaths, type DiscordBotActions } from '@osutourney/discord-bot';
import { asc, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { communitySources } from '../community/community-sources.js';

const url = process.env.TEST_DATABASE_URL;

async function seed(db: Database) {
  await db.execute(sql`truncate entitlements restart identity cascade`);
  await db.execute(sql`truncate tournaments, users, domain_events, audit_logs restart identity cascade`);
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

/** Rows the commands read beyond those of the sheets. */
async function seedBot(db: Database) {
  await seed(db);
  await db.insert(phases).values({ edition_id: 1, index: 1, name: 'Groups', type: 'groups' });
  await db.insert(rounds).values({ phase_id: 1, index: 3, name: 'Group A' });
  await db.insert(brackets).values({ phase_id: 1, name: 'Groups', type: 'round_robin' });
  await db.insert(staffMembers).values({ edition_id: 1, user_id: 4, roles: ['referee'] });
  await db.insert(scheduleRequests).values({ edition_id: 1, requested_by: 1, type: 'bracket_propose_time' });
  await db.update(matches).set({ home_team_id: 1, away_team_id: 2 });
  await db.insert(entitlements).values({
    guild_id: '1', key: 'donation', plan: 'donor', source: 'paddle', expiresAt: new Date('2031-01-01T00:00:00Z'),
  });
}

/** Commands as typed: path, options and who asks. */
type Case = [string, Record<string, string | number | boolean>?, string?, string?];
const cases: Case[] = [
  ['bot.about'], ['verify'], ['account.me'], ['account.me', {}, 'd9'],
  ['tournament.list'], ['tournament.get'], ['tournament.create', { name: 'Other' }, 'd1', '8'],
  ['tournament.update', { name: 'Cup 2', short_name: 'C2' }],
  ['edition.list'], ['edition.get'], ['edition.get', { id: 1 }], ['edition.get', { id: 99 }],
  ['edition.set-status', { status: 'screening' }], ['edition.set-status', { status: 'completed' }],
  ['edition.create', { name: 'Second' }], ['edition.open'], ['edition.close'],
  ['team.list'], ['team.get', { id: 1 }], ['team.get', { id: 99 }],
  ['team.create', { name: 'Green', members: 'free' }, 'd3'], ['team.invite', { player: 'free' }], ['team.join', { id: 1 }, 'd3'],
  ['roster.list'], ['player.list'], ['player.get', { id: 1 }], ['player.get', { id: 5 }], ['player.get', { id: 99 }],
  ['player.register'], ['player.register', {}, 'd4'], ['player.register', {}, 'd9'],
  ['staff.list'], ['staff.add', { user_id: 4, role: 'streamer' }], ['staff.remove', { user_id: 4 }],
  ['round.list'], ['round.get', { id: 1 }], ['round.get', { id: 3 }], ['round.get', { id: 99 }],
  ['mappool.list'], ['mappool.get', { id: 1 }], ['mappool.get', { id: 99 }],
  ['mappool.publish', { id: 2 }], ['mappool.generate-pack', { id: 1 }],
  ['bracket.list'], ['bracket.get', { id: 1 }], ['bracket.get', { id: 2 }], ['bracket.get', { id: 99 }],
  ['bracket-node.get', { id: 1 }], ['bracket-node.get', { id: 99 }],
  ['bracket-node.advance', { id: 1, winner_team_id: 1 }],
  ['lobby.list'], ['lobby.show', { id: 1 }], ['lobby.show', { id: 99 }],
  ['lobby.create', { name: 'Extra', round_id: 3 }], ['lobby.create', { name: 'Extra', round_id: 99 }],
  ['lobby.schedule', { id: 3, schedule_at: '2031-01-01T10:00:00Z' }],
  ['lobby.lock-scores', { id: 1, locked: true }], ['lobby.set-referee', { id: 1, user_id: 4 }],
  ['lobby.claim-referee', { id: 1 }, 'd2'], ['lobby.leave-referee', { id: 1 }, 'd2'],
  ['lobby.set-osu-lobby', { id: 1, osu_lobby_id: '123' }], ['lobby.import-scores', { lobby_id: 1, osu_match_id: '9' }],
  ['match.list'], ['match.show', { id: 1 }], ['match.show', { id: 99 }],
  ['match.forfeit', { id: 1, winner_team_id: 1 }], ['match.forfeit', { id: 1, winner_team_id: 9 }],
  ['schedule.list'], ['schedule.propose-lobby', { round_id: 1, schedule_at: '2031-02-01T10:00:00Z' }],
  ['schedule.join-lobby', { lobby_id: 2 }], ['schedule.switch-lobby', { lobby_id: 2, from_lobby_id: 1 }],
  ['schedule.request', { schedule_at: '2031-02-01T10:00:00Z', match_id: 1 }],
  ['schedule.request', { schedule_at: '2031-02-01T10:00:00Z', match_id: 99 }],
  ['schedule.confirm', { id: 1 }], ['schedule.confirm', { id: 99 }],
  ['follow.team', { name: 'RED' }], ['follow.team', { name: 'none' }], ['follow.player', { user: 'd5' }],
  ['follow.match', { id: 1 }], ['follow.list'], ['follow.stop', { type: 'team', id: 1 }], ['follow.list'],
  ['account.unlink', {}, 'd4'], ['account.me', {}, 'd4'],
];

describe.skipIf(!url)('Discord slash commands (real Postgres)', () => {
  let db: Database;
  const calls: unknown[] = [];
  const record = (name: string, result: unknown = {}) => async (...args: unknown[]) => {
    calls.push([name, ...args]);
    return result;
  };
  const actions = {
    hasCapability: record('hasCapability', true),
    registerPlayer: record('registerPlayer'),
    createTeam: record('createTeam', { id: 9, name: 'Green' }),
    invitePlayer: record('invitePlayer'),
    requestToJoin: record('requestToJoin', { status: 'pending' }),
    setStaff: record('setStaff'),
    createEdition: record('createEdition', { id: 2, name: 'Second' }),
    setEditionStatus: record('setEditionStatus'),
    advanceNode: record('advanceNode'),
    forfeitLobby: record('forfeitLobby'),
    editionTeamId: record('editionTeamId', 1),
    joinQualifierLobby: record('joinQualifierLobby', { id: 2, name: 'Q2' }),
    switchQualifierLobby: record('switchQualifierLobby', { id: 2, name: null }),
    requestSchedule: record('requestSchedule', { id: 7 }),
    approveSchedule: record('approveSchedule'),
  } as DiscordBotActions;
  const queue = { add: vi.fn(async () => ({})) };

  beforeAll(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db = createDb(`${url!}?client_min_messages=warning`);
    await seedBot(db);
  });

  it('answer each command and leave the same rows behind', async () => {
    const bot = new DiscordBotService(
      actions, new FollowService(createCommunityStore({ dbRead: db, dbWrite: db }), communitySources(db)), discordBotSources(db),
      undefined, queue, queue,
    );
    for (const [path, options = {}, discordId = 'd1', permissions = '0'] of cases) {
      const [name, sub] = path.split('.') as [string, string];
      calls.length = 0;
      const reply = await bot.handleInteraction({
        type: 2,
        guild_id: '1',
        member: { user: { id: discordId }, permissions },
        data: { name, options: [{ name: sub, options: Object.entries(options).map(([key, value]) => ({ name: key, value })) }] },
      });
      const answer = (reply as { data: { content: string } }).data.content.replace(/<t:\d+:f>/g, '<time>');
      expect({ answer, calls: JSON.parse(JSON.stringify(calls)) })
        .toMatchSnapshot(`${path} ${JSON.stringify(options)} ${discordId}`);
    }
    const [mapRows, lobbyRows, matchRows, tournamentRows, logged] = await Promise.all([
      db.select({ id: mappools.id, status: mappools.status, published: mappools.published }).from(mappools).orderBy(asc(mappools.id)),
      db.select({ id: lobbies.id, name: lobbies.name, status: lobbies.status, round_id: lobbies.round_id, externalId: lobbies.externalId, settings: lobbies.settings }).from(lobbies).orderBy(asc(lobbies.id)),
      db.select({ id: matches.id, scheduledAt: matches.scheduledAt }).from(matches),
      db.select({ name: tournaments.name, shortName: tournaments.shortName }).from(tournaments),
      db.select({ action: auditLogs.action, entityId: auditLogs.entityId, actor_id: auditLogs.actor_id }).from(auditLogs).orderBy(asc(auditLogs.id)),
    ]);
    expect({ mapRows, lobbyRows, matchRows, tournamentRows, logged }).toMatchSnapshot('rows');
  });

  it('covers every command', () => {
    const covered = new Set(cases.map(([path]) => path));
    const skipped = ['help', 'bot.ping'];
    expect(implementedBotCommandPaths.filter((path) => !covered.has(path) && !skipped.includes(path))).toEqual([]);
  });
});
