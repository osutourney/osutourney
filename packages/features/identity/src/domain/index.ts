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
  seasonSkin?: 'auto' | 'off' | 'spring' | 'summer' | 'autumn' | 'winter';
  seasonHemisphere?: 'north' | 'south';
};

export type DiscordUserInput = {
  discordId: string;
  username: string;
  avatarUrl?: string | null;
  profile?: Record<string, unknown>;
};

export interface UserRepository {
  upsertDiscord(input: DiscordUserInput): Promise<User>;
  findById(id: number): Promise<User | undefined>;
  linkOsu(
    id: number,
    osuId: string,
    input?: {
      username?: string;
      avatarUrl?: string | null;
      countryCode?: string | null;
      tokens?: Record<string, unknown>;
    },
  ): Promise<User | undefined>;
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
