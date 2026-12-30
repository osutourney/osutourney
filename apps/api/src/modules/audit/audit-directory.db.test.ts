/** The audit views join nothing: this runs them against a real Postgres. Opt in with TEST_DATABASE_URL. */
import { getAuditByEdition, listAuditByEdition, listAuditByGuild, recordAudit } from '@osutourney/audit';
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { auditDirectory } from './audit-directory.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('audit views (real Postgres)', () => {
  it('names the actor, finds them by name and keeps guilds apart', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users, audit_logs restart identity cascade`);
    await db.insert(tournaments).values([
      { main_guild_id: '7', name: 'Cup', shortName: 'CUP' }, { main_guild_id: '8', name: 'Other', shortName: 'OTH' },
    ]);
    await db.insert(editions).values([
      { tournament_id: 1, index: 1, name: 'First' }, { tournament_id: 2, index: 1, name: 'Theirs' },
    ]);
    await db.insert(users).values({ username: 'lehe' });
    await recordAudit(db, { actor_id: 1, action: 'team.create', entityType: 'team', entityId: '3', metadata: { edition_id: 1 } });
    await recordAudit(db, { action: 'team.delete', entityType: 'team', entityId: '4', metadata: { edition_id: 2 } });
    const directory = auditDirectory(db);

    expect(await listAuditByEdition(db, directory, 1, { page: '1', q: 'leh' })).toMatchObject({
      items: [{ action: 'team.create', actor_name: 'lehe' }], meta: { total: 1 },
    });
    expect(await listAuditByEdition(db, directory, 1, { q: 'nobody' })).toEqual([]);
    expect(await getAuditByEdition(db, directory, 2, 1)).toBeNull();
    expect(await listAuditByGuild(db, directory, '7')).toMatchObject([
      { action: 'team.create', edition_name: 'First', tournament_name: 'Cup', edition_id: 1 },
    ]);
  });
});
