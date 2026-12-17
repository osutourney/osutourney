import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import { ProductService } from './index.js';

describe('schedule approval', () => {
  it('creates and seats the team in a proposed qualifier lobby', async () => {
    const request = {
      id: 1,
      edition_id: 2,
      team_id: 3,
      status: 'pending',
      type: 'qualifier_propose_lobby',
      payload: { round_id: 4, schedule_at: '2026-11-14T20:00:00.000Z' },
    };
    const dbRead = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn(async () => [request]) })),
        })),
      })),
    };
    const inserts: Array<Record<string, unknown>> = [];
    const dbWrite = {
      transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run({
        insert: vi.fn(() => ({
          values: vi.fn((values: Record<string, unknown>) => {
            inserts.push(values);
            return { returning: vi.fn(async () => [{ id: 5, ...values }]) };
          }),
        })),
        update: vi.fn(() => ({
          set: vi.fn((values: Record<string, unknown>) => ({
            where: vi.fn(() => ({ returning: vi.fn(async () => [{ ...request, ...values }]) })),
          })),
        })),
      })),
    };
    const service = new ProductService(
      { dbRead, dbWrite } as unknown as DbPair,
      vi.fn(async () => undefined),
    );
    await service.approveScheduleRequest(1, {});
    expect(inserts[0]).toMatchObject({
      edition_id: 2,
      round_id: 4,
      settings: { team_ids: [3] },
    });
  });

  it('moves a team between qualifier lobbies', async () => {
    const request = {
      id: 1,
      edition_id: 2,
      team_id: 3,
      status: 'pending',
      type: 'qualifier_switch_lobby',
      payload: { from_lobby_id: 10, lobby_id: 20 },
    };
    const dbRead = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn(async () => [request]) })),
        })),
      })),
    };
    const lobbies = [
      { id: 10, settings: { team_ids: [3, 4] } },
      { id: 20, settings: { team_ids: [] } },
    ];
    const settings: unknown[] = [];
    const tx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn(async () => [lobbies.shift()]) })),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn((values: Record<string, unknown>) => {
          if ('settings' in values) settings.push(values.settings);
          return {
            where: vi.fn(() => ({
              returning: vi.fn(async () => [{ ...request, ...values }]),
            })),
          };
        }),
      })),
    };
    const dbWrite = { transaction: vi.fn(async (run: (value: unknown) => Promise<unknown>) => run(tx)) };
    const service = new ProductService(
      { dbRead, dbWrite } as unknown as DbPair,
      vi.fn(async () => undefined),
    );
    await service.approveScheduleRequest(1, {});
    expect(settings).toEqual([
      { team_ids: [4] },
      { team_ids: [3] },
    ]);
  });
});
