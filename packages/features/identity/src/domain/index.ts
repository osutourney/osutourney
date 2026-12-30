import type { SeasonSkinPreference } from '@osutourney/contracts/seasonal-skin';
export type User = {
  id: number;
  discordId: string | null;
  osuId: string | null;
  username: string;
  avatarUrl: string | null;
  countryCode?: string | null;
  timezone?: string | null;
  profile: unknown;
  disabled: boolean;
};

export type UserPreferencesPatch = {
  theme?: 'light' | 'dark' | 'system';
  timezone?: string;
  seasonSkin?: SeasonSkinPreference;
  seasonHemisphere?: 'north' | 'south';
};

export type DiscordUserInput = {
  discordId: string;
  username: string;
  avatarUrl?: string | null;
  profile?: Record<string, unknown>;
};

export type OsuUserInput = {
  osuId: string;
  username: string;
  avatarUrl?: string | null;
  countryCode?: string | null;
  tokens?: Record<string, unknown>;
};

export interface UserRepository {
  upsertDiscord(input: DiscordUserInput): Promise<User>;
  findById(id: number): Promise<User | undefined>;
  findByOsuId(osuId: string): Promise<User | undefined>;
  findByDiscordId(discordId: string): Promise<User | undefined>;
  /** Creates or updates the account that owns this osu! id. */
  upsertOsu(input: OsuUserInput): Promise<User>;
  linkOsu(id: number, input: OsuUserInput): Promise<User | undefined>;
  linkDiscord(id: number, input: DiscordUserInput): Promise<User | undefined>;
  saveDiscordTokens(id: number, tokens: Record<string, unknown>): Promise<void>;
  /** True when the user holds rows that would be lost by retiring the account. */
  hasActivity(id: number): Promise<boolean>;
  /** Atomically moves the osu! identity to an account without one and disables the source. */
  moveOsuIdentity(fromId: number, toId: number, discord: DiscordUserInput): Promise<User | undefined>;
  updatePreferences(id: number, patch: UserPreferencesPatch): Promise<User | undefined>;
}

export type ApiKeyAccessMode = 'read' | 'write';

export type ApiKeyCreateInput = {
  user_id: number;
  name: string;
  keyHash: string;
  guild_id: string;
  accessMode: ApiKeyAccessMode;
  /** `null` = every tournament in the guild. */
  tournamentIds: number[] | null;
};

export type ApiKeyRow = {
  id: number;
  user_id: number | null;
  name: string;
  guild_id: string | null;
  accessMode: ApiKeyAccessMode;
  tournamentIds: number[] | null;
  scopes: unknown;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revoked: boolean;
  createdAt: Date;
};

export interface ApiKeyRepository {
  create(input: ApiKeyCreateInput): Promise<{ id: number }>;
  listByUser(user_id: number): Promise<ApiKeyRow[]>;
  findByHash(keyHash: string): Promise<ApiKeyRow | undefined>;
  touchLastUsed(id: number): Promise<void>;
  revoke(id: number, user_id: number): Promise<ApiKeyRow | undefined>;
}

export type ClientTokenCreateInput = {
  name: string;
  tokenHash: string;
  prefixHint: string;
  /** `null` = every public tournament. */
  tournamentIds: number[] | null;
  /** `null` = default CORS policy. */
  allowedOrigins: string[] | null;
  created_by: number | null;
  expiresAt: Date | null;
};

export type ClientTokenRow = {
  id: number;
  name: string;
  prefixHint: string;
  tournamentIds: number[] | null;
  allowedOrigins: string[] | null;
  created_by: number | null;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revoked: boolean;
  createdAt: Date;
};

export interface ClientTokenRepository {
  create(input: ClientTokenCreateInput): Promise<ClientTokenRow>;
  list(): Promise<ClientTokenRow[]>;
  findByHash(tokenHash: string): Promise<ClientTokenRow | undefined>;
  touchLastUsed(id: number): Promise<void>;
  revoke(id: number): Promise<ClientTokenRow | undefined>;
}
