import { encryptSecret } from '@osutourney/domain-kit';

export { decryptSecret, encryptSecret } from '@osutourney/domain-kit';

export function encryptTokenBag(tokens: {
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: string;
  tokenType?: string;
  scope?: string;
}) {
  return {
    ...tokens,
    accessToken: encryptSecret(tokens.accessToken),
    refreshToken: encryptSecret(tokens.refreshToken),
  };
}

/** Strip OAuth token bags before auditing a user row. */
export function redactUserForAudit<T extends { profile?: unknown }>(user: T): T {
  if (user.profile === null || typeof user.profile !== 'object' || Array.isArray(user.profile)) {
    return user;
  }
  const { discordTokens: _d, osuTokens: _o, ...safeProfile } = user.profile as Record<string, unknown>;
  return { ...user, profile: safeProfile };
}
