import { createRosterStore } from '../infrastructure/store.js';
import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import {
  ScreeningAppealService,
  assertAppealFiles,
  type AppealFileStorage,
} from './screening-appeals.js';

type Screening = {
  id: number;
  player_id: number;
  status: string;
  appealable: boolean;
  appealStatus: string | null;
  appealMessages: unknown[];
};

function build(screening: Screening | null, editionStatus = 'screening') {
  const updates: unknown[] = [];
  const row = screening;
  const db = {
    dbRead: {
      select: () => ({
        from: () => ({
          innerJoin: () => ({ where: () => ({ limit: async () => (row ? [{ screening: row }] : []) }) }),
          where: () => ({ limit: async () => (row ? [row] : []) }),
        }),
      }),
    },
    dbWrite: {
      update: () => ({
        set: (values: Record<string, unknown>) => {
          updates.push(values);
          return {
            where: () => ({
              returning: async () => [{
                ...row,
                ...values,
                appealMessages: [...(row?.appealMessages ?? []), 'appended'],
              }],
            }),
          };
        },
      }),
    },
  } as unknown as DbPair;
  const audit = vi.fn(async () => undefined);
  const files: AppealFileStorage = {
    save: vi.fn(async (_id, file) => ({
      name: file.name, url: `/uploads/${file.name}`, contentType: file.contentType, size: file.buffer.length,
    })),
  };
  return { service: new ScreeningAppealService(createRosterStore(db), audit, files, {
    edition: async () => ({ status: editionStatus }),
  } as never), audit, files, updates };
}

const appealable: Screening = { id: 5, player_id: 7, status: 'rejected', appealable: true, appealStatus: null, appealMessages: [] };

describe('appeal files', () => {
  it('accepts evidence formats and rejects the rest', () => {
    expect(() => assertAppealFiles([{ name: 'proof.PNG', size: 10 }, { name: 'play.osr', size: 10 }])).not.toThrow();
    expect(() => assertAppealFiles([{ name: 'virus.exe', size: 10 }])).toThrow('Unsupported file type');
    expect(() => assertAppealFiles([{ name: 'big.mp4', size: 11 * 1024 * 1024 }])).toThrow('at most');
    expect(() => assertAppealFiles([{ name: 'a.png', size: 0 }])).toThrow('empty');
  });

  it('limits the number of files', () => {
    const many = Array.from({ length: 4 }, (_, index) => ({ name: `${index}.png`, size: 1 }));
    expect(() => assertAppealFiles(many)).toThrow('At most 3');
  });
});

describe('ScreeningAppealService', () => {
  it('stores attachments and records a pending appeal from the web', async () => {
    const { service, audit, files, updates } = build(appealable);
    const view = await service.submitAsPlayer({
      edition_id: 1, user_id: 9, message: 'I was cheating-free',
      files: [{ name: 'clip.mp4', buffer: Buffer.from('x') }],
    });
    expect(files.save).toHaveBeenCalledWith(5, expect.objectContaining({ name: 'clip.mp4', contentType: 'video/mp4' }));
    expect(updates[0]).toHaveProperty('appealStatus');
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'screening.appeal.submit', actor_id: 9, metadata: { attachments: 1 },
    }));
    expect(view.canAppeal).toBe(true);
  });

  it('refuses players without a screening, non-appealable screenings and closed appeals', async () => {
    const input = { edition_id: 1, user_id: 9, message: 'hi', files: [] };
    await expect(build(null).service.submitAsPlayer(input)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(build({ ...appealable, appealable: false }).service.submitAsPlayer(input))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(build({ ...appealable, appealStatus: 'denied' }).service.submitAsPlayer(input))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('approves the screening and the player when staff accept the appeal', async () => {
    const { service, audit, updates } = build({ ...appealable, appealStatus: 'pending' });
    await service.review(5, 2, { decision: 'accepted', message: 'Approved after review' });
    expect(updates[0]).toMatchObject({ appealStatus: 'accepted', status: 'approved', reviewer_id: 2 });
    expect(updates[1]).toMatchObject({ status: 'accepted' });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'screening.appeal.decide',
      actor_id: 2,
      metadata: { decision: 'accepted', playerApproved: true },
    }));
  });

  it('keeps the screening rejected when staff deny the appeal', async () => {
    const { service, updates } = build({ ...appealable, appealStatus: 'pending' });
    await service.review(5, 2, { decision: 'denied' });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ appealStatus: 'denied' });
    expect(updates[0]).not.toHaveProperty('status');
  });

  it('closes appeals once the edition is active', async () => {
    const input = { edition_id: 1, user_id: 9, message: 'late', files: [] };
    await expect(build(appealable, 'active').service.submitAsPlayer(input))
      .rejects.toMatchObject({ code: 'INVALID_STATE', message: expect.stringContaining('closed') });
    const pending = { ...appealable, appealStatus: 'pending' };
    await expect(build(pending, 'active').service.review(5, 2, { decision: 'accepted' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    // Replying (no decision) stays possible so staff can still answer the player.
    await expect(build(pending, 'active').service.review(5, 2, { message: 'We will not change this' })).resolves.toBeDefined();
    const view = await build(appealable, 'active').service.getMine(1, 9);
    expect(view).toMatchObject({ canAppeal: false, appealsOpen: false });
  });

  it('only decides existing, pending appeals', async () => {
    await expect(build(appealable).service.review(5, 2, { decision: 'denied' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(build({ ...appealable, appealStatus: 'denied' }).service.review(5, 2, { decision: 'accepted' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});