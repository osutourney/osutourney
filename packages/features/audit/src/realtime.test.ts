import type { Database } from '@osutourney/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const published = vi.hoisted(() => [] as Array<{ room: string; event: string; data: unknown }>);
vi.mock('ioredis', () => ({
  Redis: class {
    status = 'ready';
    on() { return this; }
    async incr() { return 1; }
    async publish(_channel: string, message: string) { published.push(JSON.parse(message)); return 1; }
  },
}));

import { emitDomainEvent, recordAudit, runWithAuditContext } from './index.js';

const db = { insert: () => ({ values: async () => undefined }) } as unknown as Database;
const asStaff = (run: () => Promise<void>) => runWithAuditContext({ editionId: () => 9 }, run);
const rooms = () => published.map((message) => message.room);

describe('realtime fan-out', () => {
  beforeEach(() => { published.length = 0; });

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
