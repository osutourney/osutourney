/** What the audit module answers, publishes and leaves in the database. Needs a real Postgres. */
import {
  appendAuditLog, appendDomainEvent, createAuditWriter, emitDomainEvent, getAuditByEdition, latestDomainEventVersion,
  listAuditByEdition, listAuditByGuild, listEventsByEdition, recordAudit, recordOutboxEvent, relayOutbox,
  runWithAuditContext,
} from '@osutourney/audit';
import { createDb, type Database } from '@osutourney/database';
import { auditLogs, domainEvents } from '@osutourney/database/audit';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { tournaments } from '@osutourney/database/tournament';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auditDirectory } from './audit-directory.js';

const published = vi.hoisted(() => [] as unknown[]);
vi.mock('@osutourney/realtime', async (original) => ({
  ...await original<object>(),
  publishRealtimeFanout: vi.fn(async (message: unknown) => { published.push(message); }),
}));

const url = process.env.TEST_DATABASE_URL;

/** Clocks change between runs; nothing else may. */
function stable(value: unknown): unknown {
  if (value instanceof Date) return '<date>';
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stable(item)]));
  }
  return value;
}

/** The refusal of the database, without the query text. */
async function refusal(run: () => Promise<unknown>) {
  try {
    return { answer: stable(await run()) };
  } catch (error) {
    const failure = error as { code?: string; message: string; cause?: { code?: string } };
    return { refused: failure.cause?.code ?? failure.code ?? failure.message };
  }
}

describe.skipIf(!url)('audit module (real Postgres)', () => {
  let db: Database;

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users, audit_logs, domain_events restart identity cascade`);
    await db.insert(tournaments).values([
      { main_guild_id: '7', name: 'Cup', shortName: 'CUP' }, { main_guild_id: '8', name: 'Other', shortName: 'OTH' },
    ]);
    await db.insert(editions).values([
      { tournament_id: 1, index: 1, name: 'First' }, { tournament_id: 1, index: 2, name: 'Second' },
      { tournament_id: 2, index: 1, name: 'Theirs' },
    ]);
    await db.insert(users).values([{ username: 'lehe', avatarUrl: 'a1' }, { username: 'ana' }]);
    published.length = 0;
  });

  const logs = async () => stable(await db.select().from(auditLogs).orderBy(asc(auditLogs.id)));
  const events = async () => stable(await db.select().from(domainEvents).orderBy(asc(domainEvents.id)));

  it('writes entries with the context of the request and announces them', async () => {
    await recordAudit(db, {
      actor_id: '1', action: 'team.create', entityType: 'team', entityId: '3',
      before: { name: 'a' }, after: { name: 'b', edition_id: 1 }, metadata: { note: 'x' },
    });
    await runWithAuditContext({ actorId: () => '2', editionId: () => 2 }, async () => {
      await recordAudit(db, { action: 'beatmap.delete', entityType: 'beatmap', entityId: '9' });
      await createAuditWriter(db)({ actor_id: 1, action: 'lobby.close', entityType: 'lobby', entityId: '5' });
    });
    await appendAuditLog(db, { actor_id: null, action: 'bot.run', entityType: 'guild', entityId: '7', metadata: { a: 1 } });
    expect({
      unknownActor: await refusal(() => recordAudit(db, { actor_id: 99, action: 'x', entityType: 'team' })),
      logs: await logs(), published: stable(published),
    }).toMatchSnapshot();
  });

  it('numbers domain events and announces the emitted ones', async () => {
    const event = { aggregateType: 'team', aggregateId: '3', type: 'team.updated', payload: { edition_id: 1, name: 'b' } };
    await emitDomainEvent(db, event);
    await emitDomainEvent(db, { ...event, version: 7, metadata: { room: 'team:3' } });
    await Promise.all([emitDomainEvent(db, event), emitDomainEvent(db, event)]);
    await runWithAuditContext({ editionId: () => 2 }, async () => {
      await emitDomainEvent(db, { ...event, aggregateId: '4', payload: {} });
      await recordOutboxEvent(db, { aggregateType: 'team', aggregateId: '3', type: 'roster.sync', payload: { user_id: 1 } });
    });
    expect({
      repeated: await refusal(() => emitDomainEvent(db, { ...event, version: 7 })),
      latest: await latestDomainEventVersion(db, '3'),
      latestOfType: await latestDomainEventVersion(db, '3', 'edition'),
      none: await latestDomainEventVersion(db, '99'),
      // The writer that loses a race burns an id, so ids are not part of the answer.
      events: (await events() as Array<{ id: number }>).map(({ id: _id, ...row }) => row), published: stable(published),
    }).toMatchSnapshot();
  });

  it('keeps events appended in a transaction inside it', async () => {
    const append = (tx: Parameters<typeof appendDomainEvent>[0], version: number) => appendDomainEvent(tx, {
      aggregateType: 'edition', aggregateId: '1', type: 'edition.updated', version, payload: {}, metadata: { edition_id: 1 },
    });
    const seen: number[] = [];
    const undone = await refusal(() => db.transaction(async (tx) => {
      await append(tx, 1);
      seen.push(await latestDomainEventVersion(tx, '1', 'edition'), await latestDomainEventVersion(db, '1', 'edition'));
      throw new Error('undo');
    }));
    await db.transaction(async (tx) => { await append(tx, 2); });
    expect({ undone, seen, events: await events(), published }).toMatchSnapshot();
  });

  it('relays pending events once, keeps them when publishing fails and shares them between relays', async () => {
    for (const n of [1, 2, 3, 4, 5]) {
      await recordOutboxEvent(db, { aggregateType: 'team', aggregateId: `${n}`, type: n === 5 ? 'other' : 'roster.sync', payload: { n } });
    }
    const taken: unknown[] = [];
    const take = async (event: unknown) => { taken.push(event); };
    const failed = await refusal(() => relayOutbox(db, ['roster.sync'], async (event) => {
      if (event.id === 2) throw new Error('queue down');
    }));
    const pending = async () => (await db.select().from(domainEvents).orderBy(asc(domainEvents.id)))
      .map((row) => [row.id, row.publishedAt != null]);
    const afterFailure = await pending();

    let release!: () => void;
    let holding!: () => void;
    const held = new Promise<void>((resolve) => { holding = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first: number[] = [];
    const slow = relayOutbox(db, ['roster.sync'], async (event) => { first.push(event.id); holding(); await gate; }, 2);
    await held;
    const second = await relayOutbox(db, ['roster.sync'], take);
    release();
    expect({
      failed, afterFailure, first: [await slow, first], second: [second, taken],
      again: await relayOutbox(db, ['roster.sync'], take), rows: await pending(),
    }).toMatchSnapshot();
  });

  it('lists the entries of an edition and of a guild', async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12));
    await db.insert(auditLogs).values([
      { actor_id: 1, action: 'team.create', entityType: 'team', entityId: '1', createdAt: day(1), metadata: { edition_id: 1 } },
      { actor_id: 2, action: 'team.delete', entityType: 'team', entityId: '2', createdAt: day(2), after: { edition_id: 1 } },
      { action: 'player.update', entityType: 'player', entityId: '3', createdAt: day(3), before: { edition_id: '1', n: 1 } },
      { action: 'edition.update', entityType: 'edition', entityId: '1', createdAt: day(4), after: ['not', 'an', 'object'] },
      {
        action: 'bot.run', entityType: 'guild', entityId: '7', createdAt: day(5),
        metadata: { edition_id: 1, actor_name: 'Bot', actor_avatar: 'b', actor_kind: 'bot', request_id: 'r', ip: 'i', user_agent: 'u' },
      },
      { actor_id: 1, action: 'team.create', entityType: 'team', entityId: '4', createdAt: day(6), metadata: { edition_id: 2 } },
      { actor_id: 1, action: 'team.create', entityType: 'team', entityId: '5', createdAt: day(7), metadata: { edition_id: 3 } },
    ]);
    await db.insert(domainEvents).values([1, 2, 3].map((n) => ({
      aggregateType: 'team', aggregateId: `${n}`, type: 't', version: 1, payload: {},
      occurredAt: day(n), metadata: { edition_id: n === 3 ? 2 : 1 },
    })));
    const directory = auditDirectory(db);
    const list = (query?: Record<string, string>) => listAuditByEdition(db, directory, 1, query);
    expect(stable({
      all: await list(),
      paged: await list({ page: '2', limit: '2' }),
      odd: await list({ page: 'x', limit: '1000' }),
      byActor: await list({ page: '1', q: 'leh' }),
      byAction: await list({ q: ' DELETE ' }),
      byResourceText: await list({ q: 'play' }),
      action: await list({ action: 'team.create' }),
      resource: await list({ page: '1', resource: 'team', limit: '1' }),
      range: await list({ from: '2026-01-02', to: '2026-01-03' }),
      empty: await list({ page: '1', q: 'nobody' }),
      one: await getAuditByEdition(db, directory, 1, 2),
      elsewhere: await getAuditByEdition(db, directory, 2, 2),
      guild: await listAuditByGuild(db, directory, '7'),
      noGuild: await listAuditByGuild(db, directory, '1'),
      events: await listEventsByEdition(db, 1),
    })).toMatchSnapshot();
  });
});
