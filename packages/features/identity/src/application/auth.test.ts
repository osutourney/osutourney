import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeOAuthState,
  encodeOAuthState,
  encryptSecret,
  signAccessJwt,
  signRefreshJwt,
  verifyAccessJwt,
  verifyRefreshJwt,
} from './index.js';

const originalSecret = process.env.JWT_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
const originalTokenKey = process.env.TOKEN_ENCRYPTION_KEY;

afterEach(() => {
  process.env.JWT_SECRET = originalSecret;
  process.env.NODE_ENV = originalNodeEnv;
  if (originalTokenKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
  else process.env.TOKEN_ENCRYPTION_KEY = originalTokenKey;
  vi.useRealTimers();
});

describe('auth JWTs', () => {
  it('keeps access and refresh tokens type-separated', async () => {
    process.env.JWT_SECRET = 'test-secret';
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
    process.env.NODE_ENV = 'production';
    delete process.env.TOKEN_ENCRYPTION_KEY;
    expect(() => encryptSecret('oauth-access-token')).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('encrypts when a 32-byte key is configured', () => {
    process.env.NODE_ENV = 'production';
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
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
