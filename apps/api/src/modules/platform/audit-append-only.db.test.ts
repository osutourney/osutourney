/** The audit record only grows. Needs a real Postgres. */
import { createDb, type Database } from '@osutourney/database';
import { auditLogs } from '@osutourney/database/audit';
import { users } from '@osutourney/database/identity';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('audit logs (real Postgres)', () => {
  let db: Database;

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate audit_logs, users restart identity cascade`);
    await db.insert(users).values({ osuId: '1', username: 'ref' });
    await db.insert(auditLogs).values({ actor_id: 1, action: 'lobby.panic', entityType: 'lobby', entityId: '1' });
  });

  it('cannot be rewritten or erased', async () => {
    await expect(db.update(auditLogs).set({ action: 'other' })).rejects.toThrow();
    await expect(db.update(auditLogs).set({ actor_id: null, action: 'other' })).rejects.toThrow();
    await expect(db.delete(auditLogs)).rejects.toThrow();
    expect(await db.select().from(auditLogs)).toHaveLength(1);
  });

  it('still lets an account be deleted', async () => {
    await db.delete(users).where(eq(users.id, 1));
    expect(await db.select().from(auditLogs)).toMatchObject([{ actor_id: null, action: 'lobby.panic' }]);
  });
});
