import { describe, expect, it, vi } from 'vitest';
import { isStagingExemptPath, StagingAccessService } from './index.js';

describe('isStagingExemptPath', () => {
  it('exempts auth, health, public site, and staging status routes', () => {
    expect(isStagingExemptPath('/auth/discord')).toBe(true);
    expect(isStagingExemptPath('/health')).toBe(true);
    expect(isStagingExemptPath('/site/contributors')).toBe(true);
    expect(isStagingExemptPath('/staging-access/status')).toBe(true);
    expect(isStagingExemptPath('/staging-access/me')).toBe(true);
    expect(isStagingExemptPath('/webhooks/paddle')).toBe(true);
  });

  it('does not exempt dashboard or ops mutations', () => {
    expect(isStagingExemptPath('/dashboard/tournaments')).toBe(false);
    expect(isStagingExemptPath('/ops/overview')).toBe(false);
  });
});

describe('StagingAccessService.resolveUserId', () => {
  it('resolves discord_id through users lookup', async () => {
    const limit = vi.fn().mockResolvedValue([{ id: 'user-1' }]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const service = new StagingAccessService({
      dbRead: { select } as never,
      dbWrite: {} as never,
    }, true, vi.fn());
    await expect(service.resolveUserId({ discord_id: '123' })).resolves.toBe('user-1');
    expect(where).toHaveBeenCalled();
  });

  it('prefers explicit user_id', async () => {
    const service = new StagingAccessService({
      dbRead: {} as never,
      dbWrite: {} as never,
    }, true, vi.fn());
    await expect(service.resolveUserId({ user_id: 9, discord_id: 'ignored' }))
      .resolves.toBe(9);
  });
});
