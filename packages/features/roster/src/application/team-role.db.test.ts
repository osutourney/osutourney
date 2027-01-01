/** A team gets one Discord role, whoever asks first. Opt in with TEST_DATABASE_URL. */
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { claimTeamDiscordRole } from '../infrastructure/writes.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('team Discord role (real Postgres)', () => {
  it('keeps the first role claimed and replaces only a value that is not an id', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.execute(sql`insert into teams (edition_id, name, settings) values (1, 'A', '{"color":"red"}'), (1, 'B', '{"discordRoleId":"../x"}')`);

    await expect(claimTeamDiscordRole(db, 1, '111')).resolves.toBe('111');
    await expect(claimTeamDiscordRole(db, 1, '222')).resolves.toBe('111');
    await expect(claimTeamDiscordRole(db, 2, '333')).resolves.toBe('333');
    const rows = await db.execute(sql`select settings from teams order by id`);
    expect(JSON.parse(JSON.stringify(rows.rows ?? rows))).toMatchObject([
      { settings: { color: 'red', discordRoleId: '111' } }, { settings: { discordRoleId: '333' } },
    ]);
  });
});
