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
  it('resolves discord_id through the lookup it is given', async () => {
    const lookup = vi.fn(async () => 7);
    const service = new StagingAccessService({ dbRead: {} as never, dbWrite: {} as never }, true, vi.fn(), lookup);
    await expect(service.resolveUserId({ discord_id: '123' })).resolves.toBe(7);
    expect(lookup).toHaveBeenCalledWith('123');
  });

  it('prefers explicit user_id', async () => {
    const service = new StagingAccessService({
      dbRead: {} as never,
      dbWrite: {} as never,
    }, true, vi.fn(), vi.fn());
    await expect(service.resolveUserId({ user_id: 9, discord_id: 'ignored' }))
      .resolves.toBe(9);
  });
});
