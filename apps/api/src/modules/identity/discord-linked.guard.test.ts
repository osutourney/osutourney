import type { ExecutionContext } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import type { AuthRequest } from './auth-request.js';
import { DiscordLinkedGuard } from './discord-linked.guard.js';

function setup(row: { discordId: string | null } | undefined) {
  const limit = vi.fn(async () => (row ? [row] : []));
  const select = vi.fn(() => ({ from: () => ({ where: () => ({ limit }) }) }));
  const guard = new DiscordLinkedGuard({ select } as unknown as Database);
  const run = (request: Partial<AuthRequest>) => guard.canActivate({
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext);
  return { run, select };
}

describe('DiscordLinkedGuard', () => {
  it('lets users with a linked Discord through', async () => {
    await expect(setup({ discordId: 'd-1' }).run({ userId: '1' })).resolves.toBe(true);
  });

  it('answers DISCORD_REQUIRED when only osu! is linked', async () => {
    await expect(setup({ discordId: null }).run({ userId: '1' }))
      .rejects.toMatchObject({ domainKind: 'forbidden', code: 'DISCORD_REQUIRED' });
  });

  it('rejects anonymous requests', async () => {
    await expect(setup(undefined).run({})).rejects.toThrow('Authentication required');
  });

  it('skips integration keys, which are already bound to a Discord server', async () => {
    const { run, select } = setup(undefined);
    await expect(run({ userId: '1', auth: { kind: 'apiKey' } as AuthRequest['auth'] })).resolves.toBe(true);
    expect(select).not.toHaveBeenCalled();
  });
});
