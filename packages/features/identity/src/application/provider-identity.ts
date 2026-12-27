import type { User } from '../domain/index.js';

export type ProviderIdentity = {
  username: string;
  avatarUrl: string | null;
  countryCode: string | null;
};

export type AuthMeUser = User & {
  discordUsername: string | null;
  discordAvatarUrl: string | null;
  osuUsername: string | null;
  osuAvatarUrl: string | null;
  osuCountryCode: string | null;
};

function asProfile(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readCountryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function readProviderIdentity(value: unknown): ProviderIdentity | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.username !== 'string' || !row.username.trim()) return null;
  return {
    username: row.username,
    avatarUrl: typeof row.avatarUrl === 'string' ? row.avatarUrl : null,
    countryCode: readCountryCode(row.countryCode ?? row.country_code),
  };
}

export function osuAvatarFallback(osuId: string | null): string | null {
  if (!osuId) return null;
  return `https://a.ppy.sh/${osuId}`;
}

/** Strip OAuth tokens and project provider display fields for `/auth/me`. */
export function projectAuthMe(user: User): AuthMeUser {
  const profile = asProfile(user.profile);
  const { discordTokens: _discordTokens, osuTokens: _osuTokens, ...safeProfile } = profile;
  const discord = readProviderIdentity(profile.discordIdentity);
  const osu = readProviderIdentity(profile.osuIdentity);
  return {
    ...user,
    profile: safeProfile,
    // Accounts older than `discordIdentity` kept the Discord name at the top level.
    discordUsername: user.discordId ? discord?.username ?? user.username : null,
    discordAvatarUrl: user.discordId ? discord?.avatarUrl ?? (discord ? null : user.avatarUrl) : null,
    osuUsername: osu?.username ?? null,
    osuAvatarUrl: osu?.avatarUrl ?? osuAvatarFallback(user.osuId),
    osuCountryCode: osu?.countryCode ?? readCountryCode(user.countryCode) ?? null,
  };
}
