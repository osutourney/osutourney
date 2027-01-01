import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { authConfig, requireSetting } from './auth-config.js';
import type { RefreshDenylist } from './refresh-denylist.js';

/** `ws` only opens a realtime socket: the API does not take it. */
export type AuthTokenType = 'access' | 'refresh' | 'ws';

export type VerifiedAuthJwt = {
  userId: string;
  type: AuthTokenType;
  jti?: string;
  payload: JWTPayload;
};

function requireJwtSecret(): Uint8Array {
  const { jwtSecret: value, production } = authConfig();
  requireSetting(value, 'JWT_SECRET');
  if (
    production
    && (value.length < 32
      || value === 'dev-jwt-secret-change-me'
      || value === 'dev-only-change-me')
  ) {
    throw new Error('JWT_SECRET is too weak for production');
  }
  return new TextEncoder().encode(value);
}

export const accessTtl = () => authConfig().accessTtl;
export const refreshTtl = () => authConfig().refreshTtl;

async function sign(userId: string, type: AuthTokenType, ttl: string): Promise<string> {
  return new SignJWT({ sub: userId, id: userId, typ: type })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setAudience(type)
    .setIssuedAt()
    .setJti(crypto.randomUUID())
    .setExpirationTime(ttl)
    .sign(requireJwtSecret());
}

async function verify(
  token: string,
  type: AuthTokenType,
  denylist?: RefreshDenylist,
): Promise<VerifiedAuthJwt> {
  const { payload } = await jwtVerify(token, requireJwtSecret(), { audience: type });
  if (payload.typ !== type) throw new Error(`JWT is not a ${type} token`);
  const jti = typeof payload.jti === 'string' ? payload.jti : undefined;
  if (type === 'refresh' && denylist && jti && await denylist.isRevoked(jti)) {
    throw new Error('Refresh token has been revoked');
  }
  const userId = subjectId(payload.sub ?? payload.id);
  if (!userId) throw new Error('JWT subject is missing');
  return { userId, type, jti, payload };
}

/** Long enough to connect with it, too short to be worth stealing. */
const WS_TICKET_TTL = '60s';

export const signWsTicket = (userId: string | number) => sign(String(userId), 'ws', WS_TICKET_TTL);
export const verifyWsTicket = (token: string) => verify(token, 'ws');
export const signAccessJwt = (userId: string | number) => sign(String(userId), 'access', accessTtl());
export const signRefreshJwt = (userId: string | number) => sign(String(userId), 'refresh', refreshTtl());
export const verifyAccessJwt = (token: string) => verify(token, 'access');
export const verifyRefreshJwt = (token: string, denylist?: RefreshDenylist) =>
  verify(token, 'refresh', denylist);

/** Compatibility aliases for callers that only issue access tokens. */
export const signJwt = signAccessJwt;
export const verifyJwt = verifyAccessJwt;

export async function signAuthJwtPair(userId: string | number) {
  const [accessToken, refreshToken] = await Promise.all([
    signAccessJwt(userId),
    signRefreshJwt(userId),
  ]);
  return { accessToken, refreshToken };
}

function subjectId(sub: unknown): string | undefined {
  if (typeof sub === 'string') return sub;
  if (typeof sub === 'number' && Number.isInteger(sub) && sub > 0) return String(sub);
  return undefined;
}
