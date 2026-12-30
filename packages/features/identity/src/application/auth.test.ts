import { configureSecrets } from '@osutourney/domain-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  configureAuth,
  decodeOAuthState,
  encodeOAuthState,
  encryptSecret,
  signAccessJwt,
  signRefreshJwt,
  signWsTicket,
  verifyAccessJwt,
  verifyRefreshJwt,
  verifyWsTicket,
} from './index.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('auth JWTs', () => {
  it('keeps a socket ticket useless to the API, and short', async () => {
    configureAuth({ jwtSecret: 'test-secret', accessTtl: '15m', refreshTtl: '30d', production: false });
    const ticket = await signWsTicket(7);
    await expect(verifyWsTicket(ticket)).resolves.toMatchObject({ userId: '7', type: 'ws' });
    await expect(verifyAccessJwt(ticket)).rejects.toThrow();
    await expect(verifyRefreshJwt(ticket)).rejects.toThrow();
    await expect(verifyWsTicket(await signAccessJwt(7))).rejects.toThrow();
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    await expect(verifyWsTicket(ticket)).rejects.toThrow();
  });

  it('keeps access and refresh tokens type-separated', async () => {
    configureAuth({ jwtSecret: 'test-secret', accessTtl: '15m', refreshTtl: '30d', production: false });
    const access = await signAccessJwt('user-1');
    const refresh = await signRefreshJwt('user-1');

    await expect(verifyAccessJwt(access)).resolves.toMatchObject({ userId: 'user-1', type: 'access' });
    await expect(verifyRefreshJwt(refresh)).resolves.toMatchObject({ userId: 'user-1', type: 'refresh' });
    await expect(verifyRefreshJwt(access)).rejects.toThrow();
    await expect(verifyAccessJwt(refresh)).rejects.toThrow();
  });
});

describe('TOKEN_ENCRYPTION_KEY', () => {
  it('rejects encrypting secrets in production without a key', () => {
    configureSecrets({ key: '', production: true });
    expect(() => encryptSecret('oauth-access-token')).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('encrypts when a 32-byte key is configured', () => {
    configureSecrets({ key: Buffer.alloc(32, 9).toString('base64'), production: true });
    const encrypted = encryptSecret('oauth-access-token');
    expect(encrypted?.startsWith('enc:v1:')).toBe(true);
  });
});

describe('OAuth state', () => {
  it('verifies signed payloads and rejects tampering', () => {
    const state = encodeOAuthState({ userId: 'user-1', redirect: '/dashboard' }, 'state-secret');
    expect(decodeOAuthState(state, 'state-secret')).toMatchObject({
      userId: 'user-1',
      redirect: '/dashboard',
    });
    expect(decodeOAuthState(`${state}x`, 'state-secret')).toBeNull();
    expect(decodeOAuthState(state, 'wrong-secret')).toBeNull();
  });

  it('rejects expired state', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const state = encodeOAuthState({}, 'state-secret', 1);
    vi.setSystemTime(new Date('2026-01-01T00:00:02Z'));
    expect(decodeOAuthState(state, 'state-secret')).toBeNull();
  });
});
