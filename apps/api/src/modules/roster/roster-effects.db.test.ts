/** What each roster change does on Discord, through the outbox. Needs a real Postgres. */
import { relayOutbox } from '@osutourney/audit';
import { ROSTER_EFFECT_TYPES, rosterEffectSchema } from '@osutourney/contracts/outbox';
import { roleSyncSources } from '@osutourney/wiring';
import { createDb, type Database } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { DiscordRoleSync, handleRosterEffect, type DiscordGuildService } from '@osutourney/discord-bot';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { RosterObserver } from './roster-observer.js';

const url = process.env.TEST_DATABASE_URL;

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, domain_events restart identity cascade`);
  await db.insert(users).values([
    { osuId: '11', username: 'captain', discordId: 'd1' },
    { osuId: '22', username: 'mate', discordId: 'd2' },
    { osuId: '33', username: 'nodiscord' },
  ]);
  await db.insert(tournaments).values([
    { main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' },
    { main_guild_id: '', name: 'No server', shortName: 'NS' },
  ]);
  const discordSetup = { roles: [
    { key: 'player', discordRoleId: 'role-player' },
    { key: 'referee', discordRoleId: 'role-ref' },
    { key: 'streamer', discordRoleId: 'role-stream', enabled: false },
  ] };
  await db.insert(editions).values([1, 2].map((tournament_id) => ({
    tournament_id, index: 1, name: 'E', status: 'registration', teamFormationMode: 'players',
    teamSize: 2, teamRoster: 3, gamemode: 'osu', settings: { discordSetup },
  })));
  await db.insert(teams).values([
    { edition_id: 1, name: 'Red', captain_id: 1 },
    { edition_id: 1, name: 'Blue', captain_id: 2, settings: { discordRoleId: 'role-blue', color: 'x' } },
    { edition_id: 2, name: 'Alone', captain_id: 1 },
  ]);
  await db.insert(players).values([
    { edition_id: 1, user_id: 1, team_id: 1 },
    { edition_id: 1, user_id: 2, team_id: 1 },
    { edition_id: 1, user_id: 3, team_id: 1 },
  ]);
  await db.insert(staffMembers).values({ edition_id: 1, user_id: 2, roles: ['referee'] });
}

describe.skipIf(!url)('roster effects on Discord (real Postgres)', () => {
  let db: Database;
  let calls: unknown[][];
  const record = (name: string, result: unknown) => async (...args: unknown[]) => {
    calls.push([name, ...args]);
    return result;
  };
  const guild = {
    createRole: record('createRole', 'role-new'),
    renameRole: record('renameRole', true),
    deleteRole: record('deleteRole', true),
    addMemberRole: record('addMemberRole', true),
    removeMemberRole: record('removeMemberRole', true),
  } as unknown as DiscordGuildService;

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    calls = [];
  });

  /** Makes the change known and waits until everything it triggers is done. */
  async function happens(run: (observer: RosterObserver) => unknown) {
    await run(new RosterObserver(db));
    const sync = new DiscordRoleSync(roleSyncSources({ dbRead: db, dbWrite: db }), guild);
    await relayOutbox(db, ROSTER_EFFECT_TYPES, (event) => handleRosterEffect(sync, rosterEffectSchema.parse(event)));
    const rows = await db.select({ name: teams.name, settings: teams.settings }).from(teams).orderBy(asc(teams.id));
    return { calls, teams: rows };
  }

  const cases: Array<[string, (observer: RosterObserver) => unknown]> = [
    ['player registered', (o) => o.playerRegistered(1, 1)],
    ['player without Discord registered', (o) => o.playerRegistered(1, 3)],
    ['registered where there is no server', (o) => o.playerRegistered(2, 1)],
    ['joined a team without role', (o) => o.teamJoined(1, 2)],
    ['joined a team with role', (o) => o.teamJoined(2, 1)],
    ['team created', (o) => o.teamCreated(1, 1)],
    ['team created without captain', (o) => o.teamCreated(1, null)],
    ['team renamed', (o) => o.teamRenamed(2, 'Azure')],
    ['team without role renamed', (o) => o.teamRenamed(1, 'Crimson')],
    ['team deleted', (o) => o.teamDeleted(2, { settings: { discordRoleId: 'role-blue' }, edition_id: 1 })],
    ['staff added', (o) => o.staffChanged({ edition_id: 1, user_id: 2, roles: ['referee', 'streamer'], active: true })],
    ['staff removed', (o) => o.staffChanged({ edition_id: 1, user_id: 2, roles: ['referee'], active: false })],
    ['staff without row', (o) => o.staffChanged(undefined)],
  ];

  it.each(cases)('%s', async (_name, run) => {
    expect(await happens(run)).toMatchSnapshot();
  });
});
