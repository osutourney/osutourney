import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { BillingService } from '@osutourney/billing';
import type { GuildAdminAccessService } from './guild-admin-access.service.js';
import { GuildAccessGuard } from './guild-access.guard.js';

function check(staff: boolean, admin: boolean, userId?: string) {
  const guard = new GuildAccessGuard(
    { assertGuildAccess: vi.fn(async () => staff) } as unknown as BillingService,
    { isGuildAdmin: vi.fn(async () => admin) } as unknown as GuildAdminAccessService,
  );
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ userId, params: { guildId: '100' } }) }),
  } as unknown as ExecutionContext;
  return guard.canActivate(context);
}

describe('GuildAccessGuard', () => {
  it('lets staff and Discord admins of the server in', async () => {
    await expect(check(true, false, '1')).resolves.toBe(true);
    await expect(check(false, true, '1')).resolves.toBe(true);
  });
  it('keeps everyone else out', async () => {
    await expect(check(false, false, '1')).rejects.toThrow('Guild access denied');
    await expect(check(true, true)).rejects.toThrow('Authentication required');
  });
});
