import { configureSecrets } from '@osutourney/domain-kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountKeyForEdition, getEditionIrcConfig, hasIrcCredentials, patchEditionIrcConfig,
  readStoredIrcConfig, recordEditionIrcTest, resolveIrcCredentials, shouldWarmupLobbyIrc,
} from './application/index.js';

const KEY = Buffer.from('01234567890123456789012345678901', 'utf8').toString('base64');

describe('edition IRC config', () => {
  beforeEach(() => {
    configureSecrets({ key: KEY, production: false });
  });

  it('encrypts the password and never returns it in the view', async () => {
    const settings: Record<string, unknown> = {};
    const repo = {
      get: vi.fn().mockResolvedValue({ edition: { settings } }),
      mergeSettings: vi.fn().mockImplementation(async (_id: number, values: Record<string, unknown>) => {
        Object.assign(settings, values);
        return { id: 9 };
      }),
    };
    const audit = vi.fn();
    const view = await patchEditionIrcConfig(repo as never, audit, 9, {
      username: 'ref-bot',
      password: 'irc-secret',
      playersCanEnableAutoreferee: true,
    });
    expect(view.username).toBe('ref-bot');
    // Host / port default to the official server; warmup / idle tuning keeps its internal defaults.
    expect(view).toMatchObject({ host: 'irc.ppy.sh', port: 6667, warmupMinutes: 8, idleCloseMinutes: 3 });
    expect(view.hasPassword).toBe(true);
    expect(view.enabled).toBe(false);
    expect(view.playersCanEnableAutoreferee).toBe(true);
    expect(settings.playersCanEnableAutoreferee).toBe(true);
    expect(JSON.stringify(view)).not.toContain('irc-secret');
    const stored = readStoredIrcConfig(9, settings);
    expect(stored?.accountKey).toBe('edition:9');
    expect(stored?.passwordEncrypted).not.toContain('irc-secret');
    expect(hasIrcCredentials(stored)).toBe(true);
    expect(resolveIrcCredentials(stored!).password).toBe('irc-secret');
    expect(audit).toHaveBeenCalledOnce();
    expect(JSON.stringify(audit.mock.calls[0]![0])).not.toContain('irc-secret');

    const fetched = await getEditionIrcConfig(repo as never, 9);
    expect(fetched?.testStatus).toBe('unverified');
    expect(fetched?.playersCanEnableAutoreferee).toBe(true);
    await recordEditionIrcTest(repo as never, 9, { ok: true, mode: 'reused' });
    expect((await getEditionIrcConfig(repo as never, 9))?.testStatus).toBe('ok');
  });

  it('stores a custom host and port and keeps them on later saves', async () => {
    const settings: Record<string, unknown> = {};
    const repo = {
      get: vi.fn().mockResolvedValue({ edition: { settings } }),
      mergeSettings: vi.fn().mockImplementation(async (_id: number, values: Record<string, unknown>) => {
        Object.assign(settings, values);
        return { id: 9 };
      }),
    };
    const audit = vi.fn();
    await patchEditionIrcConfig(repo as never, audit, 9, {
      username: 'ref-bot', password: 'irc-secret', host: 'irc.example.org', port: 6697,
    });
    const view = await patchEditionIrcConfig(repo as never, audit, 9, { username: 'ref-bot2' });
    expect(view).toMatchObject({ username: 'ref-bot2', host: 'irc.example.org', port: 6697 });
  });

  it('builds edition-scoped account keys', () => {
    expect(accountKeyForEdition(12)).toBe('edition:12');
  });

  it('warms lobbies by per-lobby enable (or legacy edition enabled)', () => {
    const irc = {
      enabled: false,
      username: 'bot',
      passwordEncrypted: 'x',
      accountKey: 'edition:1',
      warmupMinutes: 8,
      idleCloseMinutes: 3,
      testStatus: 'ok' as const,
    };
    expect(shouldWarmupLobbyIrc({ irc, lobbySettings: { autorefereeEnabled: true } })).toBe(true);
    expect(shouldWarmupLobbyIrc({ irc, lobbySettings: {} })).toBe(false);
    expect(shouldWarmupLobbyIrc({
      irc: { ...irc, enabled: true },
      lobbySettings: {},
    })).toBe(true);
    expect(shouldWarmupLobbyIrc({
      irc: { ...irc, enabled: true },
      lobbySettings: { autorefereeEnabled: false },
    })).toBe(false);
  });
});
