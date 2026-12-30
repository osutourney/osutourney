import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '@osutourney/domain-kit';
import { createProductStore, ProductService } from '../../index.js';
import { stubSources } from '../../domain/sources.fixture.js';

function serviceWith(row: Record<string, unknown> | undefined) {
  const updates: Array<Record<string, unknown>> = [];
  const dbRead = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(async () => (row ? [row] : [])) })) })),
    })),
  };
  const dbWrite = {
    update: vi.fn(() => ({
      set: vi.fn((values: Record<string, unknown>) => {
        updates.push(values);
        return { where: vi.fn(() => ({ returning: vi.fn(async () => [{ ...row, ...values }]) })) };
      }),
    })),
  };
  const audit = vi.fn(async () => undefined);
  const service = new ProductService(createProductStore({ dbRead, dbWrite } as unknown as DbPair), audit, undefined, 'https://app.test', stubSources());
  return { service, updates, audit, dbWrite };
}

const row = { id: 9, user_id: 1, recurrence: { weekly: [], dateOverrides: { '2026-01-01': [], '2026-01-02': [] } } };

describe('availability overrides ownership', () => {
  it('rejects every mutation from another user without writing', async () => {
    const { service, dbWrite, audit } = serviceWith(row);
    const attempts = [
      () => service.setDateOverrides(9, 2, {}),
      () => service.upsertDayOverride(9, 2, { date: '2026-01-03', slots: [] }),
      () => service.deleteDayOverride(9, 2, '2026-01-01'),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toMatchObject({ domainKind: 'forbidden' });
    }
    expect(dbWrite.update).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it('reports a missing row as not found', async () => {
    const { service } = serviceWith(undefined);
    await expect(service.deleteDayOverride(9, 1, '2026-01-01')).rejects.toBeInstanceOf(DomainError);
    await expect(service.deleteDayOverride(9, 1, '2026-01-01')).rejects.toMatchObject({ domainKind: 'not_found' });
  });

  it('lets the owner delete one day and keeps the others', async () => {
    const { service, updates, audit } = serviceWith(row);
    await service.deleteDayOverride(9, 1, '2026-01-01');
    expect(updates[0]?.recurrence).toEqual({ weekly: [], dateOverrides: { '2026-01-02': [] } });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'availability.delete_day_override' }));
  });

  it('replaces all overrides for the owner', async () => {
    const { service, updates } = serviceWith(row);
    await service.setDateOverrides(9, 1, { '2026-02-01': [] });
    expect(updates[0]?.recurrence).toEqual({ weekly: [], dateOverrides: { '2026-02-01': [] } });
  });
});
