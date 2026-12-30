/** What every staging access operation answers and leaves in the database. Needs a real Postgres. */
import { createAuditWriter } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { auditLogs } from '@osutourney/database/audit';
import { users } from '@osutourney/database/identity';
import { stagingAccess } from '@osutourney/database/staging-access';
import { findUserIdByDiscordId } from '@osutourney/identity';
import { createStagingAccessStore, isStagingExemptPath, StagingAccessService } from '@osutourney/staging-access';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, runSteps, stable, testDatabaseUrl, watchedPair } from '../../testing/flows.fixture.js';

describe.skipIf(!testDatabaseUrl)('staging access operations (real Postgres)', () => {
  let db: Database;
  let statements: string[];
  let audits: unknown[];
  const service = (enabled: boolean) => {
    const audit = createAuditWriter(db);
    return new StagingAccessService(createStagingAccessStore(watchedPair(db, statements)), enabled, async (entry) => {
      audits.push(stable(entry));
      await audit(entry);
    }, (discordId) => findUserIdByDiscordId(db, discordId));
  };

  beforeEach(async () => {
    db ??= openTestDb();
    statements = [];
    audits = [];
    await db.execute(sql`truncate users, staging_access, audit_logs restart identity cascade`);
    await db.insert(users).values(['a', 'b', 'c', 'd'].map((name) => ({ discordId: `d${name}`, username: name })));
  });

  it('grants, revokes and answers who may come in', async () => {
    const gate = service(true);
    const open = service(false);
    const later = new Date('2035-01-01T00:00:00Z');
    const past = new Date('2020-01-01T00:00:00Z');
    const answers = await runSteps([
      ['gate', () => [gate.isGateEnabled(), gate.getStatus(), open.isGateEnabled(), open.getStatus()]],
      ['me while open', () => open.getMe(1)],
      ['me nobody', () => gate.getMe('nope')],
      ['me without grant', () => gate.getMe(1)],
      ['allowed nobody', () => gate.isAllowed(undefined)],
      ['allowed junk', () => gate.isAllowed('x')],
      ['not allowed', () => gate.isAllowed(1)],
      ['nothing to resolve', () => gate.resolveUserId({})],
      ['blank discord', () => gate.resolveUserId({ discord_id: '  ' })],
      ['unknown discord', () => gate.resolveUserId({ discord_id: 'nobody' })],
      ['by discord', () => gate.resolveUserId({ discord_id: ' db ' })],
      ['zero id', () => gate.resolveUserId({ user_id: 0, discord_id: 'dc' })],
      ['allow', () => gate.allow({ user_id: 1, granted_by: 2, reason: 'qa', expiresAt: later })],
      ['allow keeps', () => gate.allow({ user_id: 1 })],
      ['allow replaces', () => gate.allow({ discord_id: 'da', granted_by: 3, reason: 'again', expiresAt: null })],
      ['allowed', () => gate.isAllowed('1')],
      ['me', () => gate.getMe(1)],
      ['expired', () => gate.allow({ user_id: 2, expiresAt: past })],
      ['expired is out', () => gate.isAllowed(2)],
      ['deny expired', () => gate.deny(2)],
      ['deny', () => gate.deny({ discord_id: 'da' })],
      ['deny twice', () => gate.deny('1')],
      ['deny junk', () => gate.deny('junk')],
      ['deny unknown', () => gate.deny({ discord_id: 'nobody' })],
      ['revoked', () => gate.isAllowed(1)],
      ['allow again', () => gate.allow({ user_id: 1 })],
      ['unknown user', () => gate.allow({ discord_id: 'nobody' })],
      ['list', () => gate.list()],
      ['exempt', () => ['/auth/x?y=1', '/health', '/staging-access/me', '/staging-access', '', '/realtime', '/site']
        .map((path) => [path, isStagingExemptPath(path)])],
    ], statements);
    const rows = stable({
      grants: await db.select().from(stagingAccess).orderBy(asc(stagingAccess.id)),
      audit: await db.select().from(auditLogs).orderBy(asc(auditLogs.id)),
    });
    expect({ answers, audits, rows }).toMatchSnapshot();
  });
});
