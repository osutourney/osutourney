import type { ExecutionContext } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { describe, expect, it } from 'vitest';
import { ProtectedRoutesGuard } from './identity.guards.js';

function contextFor(path: string, method = 'GET'): ExecutionContext {
  const request = { path, url: path, method, headers: {}, cookies: {} };
  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}

describe('ProtectedRoutesGuard', () => {
  const guard = new ProtectedRoutesGuard({} as Database, {} as Database);

  it.each(['/dashboard/players', '/Dashboard/players', '/DASHBOARD', '/Ops/members'])(
    'asks for a session on %s',
    async (path) => {
      await expect(guard.canActivate(contextFor(path))).rejects.toThrow('Authentication token required');
    },
  );

  it('leaves public paths open', async () => {
    await expect(guard.canActivate(contextFor('/site/editions/1'))).resolves.toBe(true);
  });
});
