import type { Database } from '@osutourney/database';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const published = vi.hoisted(() => [] as Array<{ room: string; event: string; data: unknown }>);
const counters = vi.hoisted(() => [] as string[]);
const server = vi.hoisted(() => ({ hung: false, listeners: {} as Record<string, () => void> }));
vi.mock('ioredis', () => ({
  Redis: class {
    on(event: string, listener: () => void) { server.listeners[event] = listener; return this; }
    async incr(key: string) { counters.push(key); return 1; }
    publish(_channel: string, message: string) {
      published.push(JSON.parse(message));
      return server.hung ? new Promise<number>(() => undefined) : Promise.resolve(1);
    }
  },
}));

import { emitDomainEvent, recordAudit, runWithAuditContext } from '../index.js';
import { configureRealtime, publishRealtime } from '@osutourney/realtime';

configureRealtime('redis://test');

const db = { insert: () => ({ values: async () => undefined }) } as unknown as Database;
const asStaff = (run: () => Promise<void>) => runWithAuditContext({ editionId: () => 9 }, run);
const rooms = () => published.map((message) => message.room);

describe('realtime fan-out', () => {
  beforeEach(() => { published.length = 0; });

  it('drops the cached pages of a tournament whoever records the change', async () => {
    counters.length = 0;
    await recordAudit(db, { action: 'tournament.update', entityType: 'tournament', entityId: '4' });
    expect(counters).toEqual(['ot:tournament-gen:4', 'ot:tournaments-gen']);
  });

  it('says what changed without the row', async () => {
    await recordAudit(db, {
      action: 'screening.save', entityType: 'screening', entityId: '1',
      before: { notes: 'secret' }, after: { id: 1, edition_id: 9, notes: 'secret', appealMessages: ['secret'] },
    });
    await asStaff(() => recordAudit(db, {
      action: 'beatmap.create', entityType: 'beatmap', entityId: '2', after: { id: 2, osuBeatmapId: 123 },
    }));
    await emitDomainEvent(db, {
      aggregateType: 'team_sheet', aggregateId: '3', type: 'team_sheet.updated', version: 1,
      payload: { content: 'secret' }, metadata: { room: 'team-sheet:3' },
    });
    expect(published).toEqual([
      { room: 'edition:9', event: 'screening.save', data: { entity_type: 'screening', entity_id: '1' } },
      { room: 'edition:9', event: 'beatmap.create', data: { entity_type: 'beatmap', entity_id: '2' } },
      { room: 'team-sheet:3', event: 'team_sheet.updated', data: { entity_type: 'team_sheet', entity_id: '3' } },
    ]);
  });

  it('keeps the room of the entity when the edition comes from the request', async () => {
    await asStaff(() => recordAudit(db, {
      action: 'lobby.close-and-advance', entityType: 'lobby', entityId: '5', after: { lobby: { id: 5 }, node: {} },
    }));
    expect(rooms()).toEqual(['lobby:5', 'edition:9']);
  });

  it('keeps the counters of the auto-approve job', async () => {
    const progress = { job_run_id: 4, status: 'completed', total: 3, done: 3, approved: 2, skipped: 1, failed: 0 };
    await recordAudit(db, {
      action: 'screening.auto_approve.complete', entityType: 'edition', entityId: '9', after: { edition_id: 9, ...progress },
    });
    expect(published[0]).toMatchObject({ room: 'edition:9', data: progress });
  });
});

describe('publisher while Redis is down', () => {
  it('queues the message without holding the write', async () => {
    published.length = 0;
    server.hung = true;
    server.listeners.close!();
    await publishRealtime({ room: 'edition:9', event: 'beatmap.create', data: {} });
    expect(rooms()).toEqual(['edition:9']);
    server.hung = false;
    server.listeners.ready!();
  });
});

describe('domain event version', () => {
  const event = { aggregateType: 'team-workspace', aggregateId: '7', type: 'team-workspace.updated', payload: {} };
  const conflict = Object.assign(new Error('Failed query'), { cause: { code: '23505' } });

  function dbFailing(errors: unknown[]) {
    const rows: Array<{ version: unknown }> = [];
    const values = async (row: { version: unknown }) => {
      rows.push(row);
      const error = errors.shift();
      if (error) throw error;
    };
    return { rows, db: { insert: () => ({ values }) } as unknown as Database };
  }

  it('lets the database number an event without its own version', async () => {
    const { rows, db: writer } = dbFailing([]);
    await emitDomainEvent(writer, event);
    const query = new PgDialect().sqlToQuery(rows[0]!.version as SQL);
    expect(query.sql).toContain('coalesce(max("domain_events"."version"), 0) + 1');
    expect(query.params).toEqual(['team-workspace', '7']);
  });

  it('asks again when another writer took the number', async () => {
    const { rows, db: writer } = dbFailing([conflict]);
    await emitDomainEvent(writer, event);
    expect(rows).toHaveLength(2);
  });

  it('reports a repeated explicit version and any other failure', async () => {
    await expect(emitDomainEvent(dbFailing([conflict]).db, { ...event, version: 1 })).rejects.toBe(conflict);
    const down = new Error('down');
    await expect(emitDomainEvent(dbFailing([down]).db, event)).rejects.toBe(down);
  });
});
