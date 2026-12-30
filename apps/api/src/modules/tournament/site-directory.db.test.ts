/**
 * Characterization of the public directory and the tournament cards against a real Postgres.
 * Opt in with TEST_DATABASE_URL (a migrated database whose name ends in `_test`; it is wiped).
 */
import { createDb, type Database } from '@osutourney/database';
import { matches, rounds } from '@osutourney/database/competition';
import { editions, phases } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildTournamentCards, listMyTournamentCards, listTournamentDivisionsPublic, searchTournamentsPublic,
} from '@osutourney/tournament';
import { listFreeAgentsPublic } from '@osutourney/roster';
import { tournamentDirectory } from './tournament-sources.js';

const url = process.env.TEST_DATABASE_URL;
const at = new Date('2026-06-10T12:00:00.000Z');

describe.skipIf(!url)('public directory (real Postgres)', () => {
  let db: Database;
  let reader: ReturnType<typeof tournamentDirectory>;

  beforeAll(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db = createDb(`${url!}?client_min_messages=warning`);
    reader = tournamentDirectory(db);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.execute(sql`alter sequence franchise_id_seq restart`);

    const stamps = { createdAt: at, updatedAt: at };
    await db.insert(users).values(['host', 'ref', 'player', 'agent'].map((username, i) => (
      { username, osuId: String(100 + i), ...stamps })));
    await db.insert(tournaments).values([
      { main_guild_id: '1', name: 'Alpha Cup', shortName: 'AC', settings: { timezone: 'America/Mexico_City', language: 'es' } },
      { main_guild_id: '2', name: 'Beta Open', shortName: 'BO' },
      { main_guild_id: '1', name: 'Draft Only', shortName: 'DO' },
      { main_guild_id: '1', name: 'Inactive', shortName: 'IN', active: false },
    ].map((row) => ({ ...row, ...stamps })));
    await db.insert(editions).values([
      { tournament_id: 1, index: 1, name: 'Old', status: 'completed', teamSize: 2, countries: ['MX'] },
      { tournament_id: 1, index: 2, name: 'Live', status: 'active', teamSize: 3, countries: ['mx', 'us'], minRank: 100, maxRank: 5000 },
      { tournament_id: 1, index: 3, name: 'Next', status: 'draft' },
      { tournament_id: 2, index: 1, name: 'Signups', status: 'registration', gamemode: 'mania', teamSize: 1 },
      { tournament_id: 3, index: 1, name: 'Hidden', status: 'draft' },
      { tournament_id: 4, index: 1, name: 'Gone', status: 'active' },
    ].map((row) => ({ ...row, ...stamps })));
    await db.insert(divisions).values([
      { edition_id: 2, name: 'Zeta', slug: 'zeta' }, { edition_id: 2, name: 'Alfa', slug: 'alfa' },
      { edition_id: 2, name: 'Off', slug: 'off', active: false },
    ].map((row) => ({ ...row, ...stamps })));
    await db.insert(phases).values({ edition_id: 4, index: 0, name: 'Legacy', type: 'bracket', ...stamps });
    await db.insert(rounds).values([
      { division_id: 1, index: 0, name: 'Qualifiers', settings: { status: 'finished' } },
      { division_id: 1, index: 1, name: 'Semifinals', settings: { status: 'ongoing' } },
      { phase_id: 1, index: 0, name: 'Groups', settings: { status: 'upcoming' } },
    ].map((row) => ({ ...row, ...stamps })));
    await db.insert(teams).values({ edition_id: 2, division_id: 1, name: 'T', ...stamps });
    await db.insert(players).values([
      { edition_id: 2, user_id: 3, team_id: 1 }, { edition_id: 2, user_id: 4 }, { edition_id: 4, user_id: 1 },
    ].map((row) => ({ ...row, joinedAt: at, ...stamps })));
    await db.insert(matches).values({ edition_id: 2, ...stamps });
    await db.insert(staffMembers).values([
      { edition_id: 2, user_id: 1, roles: ['host'] }, { edition_id: 2, user_id: 2, roles: ['referee'] },
      { edition_id: 3, user_id: 1, roles: ['host'] }, { edition_id: 4, user_id: 2, roles: ['referee'], active: false },
    ].map((row) => ({ ...row, ...stamps })));
  });

  it('searches, filters and pages the directory', async () => {
    const searches = [
      {}, { guild_id: '1' }, { name: 'beta' }, { teamSize: '3' }, { country: 'us' },
      { timezone: 'America/Mexico_City' }, { gamemode: 'mania' }, { rank: '50' }, { rank: '200' },
      { limit: 1, page: 2 }, { limit: 1, page: 9 },
    ];
    const results = [];
    for (const input of searches) results.push({ input, result: await searchTournamentsPublic(reader, input) });
    expect(results).toMatchSnapshot();
  });

  it('builds cards by tournament, by edition and per involved user', async () => {
    expect({
      byTournament: await buildTournamentCards(reader, { tournament_ids: [1, 2, 3] }),
      byEdition: await buildTournamentCards(reader, { edition_ids: [1] }),
      drafts: await buildTournamentCards(reader, { tournament_ids: [3] }, { includeDrafts: true }),
      empty: await buildTournamentCards(reader, { tournament_ids: [3] }, { allowWithoutEdition: true }),
      none: await buildTournamentCards(reader, {}),
      host: await listMyTournamentCards(reader, '1'),
      referee: await listMyTournamentCards(reader, '2'),
      player: await listMyTournamentCards(reader, '3'),
      nobody: await listMyTournamentCards(reader, 'x'),
    }).toMatchSnapshot();
    await expect(buildTournamentCards(reader, { tournament_ids: Array.from({ length: 81 }, (_, i) => i + 1) }))
      .rejects.toThrow('max 80 ids per request');
  });

  it('lists divisions and free agents', async () => {
    expect({
      divisions: await listTournamentDivisionsPublic(db, 2),
      freeAgents: await listFreeAgentsPublic(db, 2),
    }).toMatchSnapshot();
  });
});
