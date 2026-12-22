import { createHmac, timingSafeEqual } from 'node:crypto';

export type OAuthState = {
  provider?: 'osu' | 'discord';
  /** `link` attaches the provider to `userId`; `login` starts a session. */
  intent?: 'login' | 'link';
  /** Must equal the nonce cookie of the browser that finishes the flow. */
  nonce?: string;
  userId?: string;
  redirect?: string;
  exp?: number;
  [key: string]: unknown;
};

const stateSecret = () => {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error('JWT_SECRET is not configured');
  return value;
};

export function encodeOAuthState(
  payload: OAuthState,
  secret = stateSecret(),
  ttlSeconds = 600,
): string {
  const body = Buffer.from(JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function decodeOAuthState(token: string, secret = stateSecret()): OAuthState | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch (_error) {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthState;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch (_error) {
    return null;
  }
}
