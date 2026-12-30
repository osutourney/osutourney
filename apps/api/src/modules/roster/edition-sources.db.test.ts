/**
 * The guards check staff rights in the edition this resolves, so every lookup has to run against a
 * real Postgres. Opt in with TEST_DATABASE_URL (a `_test` database).
 */
import { createDb } from '@osutourney/database';
import { bracketNodes, brackets, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { mappools } from '@osutourney/database/mappool';
import { staffMembers } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { EditionResolverService, type EditionResourceKind, createRosterStore } from '@osutourney/roster';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { editionSources } from './edition-sources.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('edition of a resource (real Postgres)', () => {
  it('asks each owner and answers with numbers', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ main_guild_id: '7', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values([
      { tournament_id: 1, index: 1, name: 'First' },
      { tournament_id: 1, index: 2, name: 'Second' },
    ]);
    await db.insert(users).values({ username: 'ref' });
    await db.insert(staffMembers).values({ edition_id: 1, user_id: 1, roles: ['referee'] });
    await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
    const [round] = await db.insert(rounds).values({ division_id: 1, index: 0, name: 'Final' }).returning();
    const [bracket] = await db.insert(brackets).values({ division_id: 1, name: 'B', type: 'single_elimination' }).returning();
    const [node] = await db.insert(bracketNodes).values({ bracket_id: bracket!.id, index: 0 }).returning();
    const [pool] = await db.insert(mappools).values({ edition_id: 1, round_id: round!.id, name: 'Final' }).returning();

    const resolver = new EditionResolverService(createRosterStore({ dbRead: db, dbWrite: db }), editionSources(db));
    expect(await resolver.resolveResource('round', round!.id)).toBe(1);
    expect(await resolver.resolveResource('bracket', bracket!.id)).toBe(1);
    expect(await resolver.resolveResource('node', node!.id)).toBe(1);
    expect(await resolver.resolveResource('mappool', pool!.id)).toBe(1);
    expect(await resolver.resolveResource('tournament', 1)).toBe(2);
    expect(await resolver.resolveResource('guild', '7')).toBe(2);
    expect(await resolver.resolveStaffEdition('guild', '7', 1)).toBe(1);
    expect(await resolver.resolveTournamentGuild(2)).toEqual({ tournamentId: 1, guildId: '7', ownerUserId: null });
    expect(await resolver.resolveScopeTarget('tournament', 1)).toEqual({ hostGuildId: '7', hostOwnerId: null });

    const kinds: EditionResourceKind[] = [
      'edition', 'player', 'team', 'staffMember', 'screening', 'invite', 'lobby', 'match', 'round', 'bracket',
      'node', 'mappool', 'beatmap', 'matchScore', 'release', 'phase', 'eligibilityPolicy', 'compositionTemplate',
      'teamSheet', 'workspace', 'availability', 'scheduleRequest', 'division', 'tournament',
    ];
    for (const kind of kinds) expect(await resolver.resolveResource(kind, 999_999), kind).toBeNull();
  });
});
