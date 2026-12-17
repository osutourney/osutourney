import { and, eq } from 'drizzle-orm';
import { apiKeys, users, type Database } from '@osutourney/database';
import type {
  ApiKeyAccessMode,
  ApiKeyCreateInput,
  ApiKeyRepository,
  ApiKeyRow,
  DiscordUserInput,
  User,
  UserPreferencesPatch,
  UserRepository,
} from '../domain/index.js';

function asProfile(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function mapUser(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    discordId: row.discordId,
    osuId: row.osuId,
    username: row.username,
    avatarUrl: row.avatarUrl,
    countryCode: row.countryCode,
    timezone: row.timezone,
    profile: row.profile,
    disabled: row.disabled,
  };
}

function parseTournamentIds(value: unknown): number[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  const ids = value.map(Number).filter((id) => Number.isInteger(id) && id > 0);
  return ids;
}

function parseAccessMode(value: unknown): ApiKeyAccessMode {
  return value === 'write' ? 'write' : 'read';
}

function mapApiKey(row: {
  id: number;
  user_id: number | null;
  name: string;
  guild_id: string | null;
  accessMode: string;
  tournamentIds: unknown;
  scopes: unknown;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revoked: boolean;
  createdAt: Date;
}): ApiKeyRow {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    guild_id: row.guild_id,
    accessMode: parseAccessMode(row.accessMode),
    tournamentIds: parseTournamentIds(row.tournamentIds),
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revoked: row.revoked,
    createdAt: row.createdAt,
  };
}

const apiKeySelect = {
  id: apiKeys.id,
  user_id: apiKeys.user_id,
  name: apiKeys.name,
  guild_id: apiKeys.guild_id,
  accessMode: apiKeys.accessMode,
  tournamentIds: apiKeys.tournamentIds,
  scopes: apiKeys.scopes,
  lastUsedAt: apiKeys.lastUsedAt,
  expiresAt: apiKeys.expiresAt,
  revoked: apiKeys.revoked,
  createdAt: apiKeys.createdAt,
};

export class DrizzleUserRepository implements UserRepository {
  constructor(
    private readonly dbWrite: Database,
    private readonly dbRead: Database = dbWrite,
  ) {}

  async upsertDiscord(input: DiscordUserInput): Promise<User> {
    const profile = asProfile(input.profile);
    const [existing] = await this.dbRead.select().from(users)
      .where(eq(users.discordId, input.discordId)).limit(1);
    if (existing) {
      const nextProfile = { ...asProfile(existing.profile), ...profile };
      const [row] = await this.dbWrite.update(users).set({
        username: input.username,
        avatarUrl: input.avatarUrl ?? existing.avatarUrl,
        profile: nextProfile,
        updatedAt: new Date(),
      }).where(eq(users.id, existing.id)).returning();
      return mapUser(row!);
    }
    const [row] = await this.dbWrite.insert(users).values({
      discordId: input.discordId,
      username: input.username,
      avatarUrl: input.avatarUrl ?? null,
      profile,
    }).returning();
    return mapUser(row!);
  }

  async findById(id: number): Promise<User | undefined> {
    const [row] = await this.dbRead.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? mapUser(row) : undefined;
  }

  async linkOsu(
    id: number,
    osuId: string,
    input?: {
      username?: string;
      avatarUrl?: string | null;
      countryCode?: string | null;
      tokens?: Record<string, unknown>;
    },
  ): Promise<User | undefined> {
    const [existing] = await this.dbRead.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) return undefined;
    const profile = asProfile(existing.profile);
    if (input?.tokens) profile.osuTokens = input.tokens;
    if (input?.username) {
      profile.osuIdentity = {
        ...(asProfile(profile.osuIdentity)),
        username: input.username,
        avatarUrl: input.avatarUrl ?? null,
      };
    }
    const [row] = await this.dbWrite.update(users).set({
      osuId,
      countryCode: input?.countryCode ?? existing.countryCode,
      profile,
      updatedAt: new Date(),
    }).where(eq(users.id, id)).returning();
    return row ? mapUser(row) : undefined;
  }

  async updatePreferences(id: number, patch: UserPreferencesPatch): Promise<User | undefined> {
    const [existing] = await this.dbRead.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) return undefined;
    const profile = asProfile(existing.profile);
    if (patch.theme !== undefined) profile.theme = patch.theme;
    if (patch.seasonSkin !== undefined) profile.seasonSkin = patch.seasonSkin;
    if (patch.seasonHemisphere !== undefined) profile.seasonHemisphere = patch.seasonHemisphere;
    const [row] = await this.dbWrite.update(users).set({
      timezone: patch.timezone ?? existing.timezone,
      profile,
      updatedAt: new Date(),
    }).where(eq(users.id, id)).returning();
    return row ? mapUser(row) : undefined;
  }
}

export class DrizzleApiKeyRepository implements ApiKeyRepository {
  constructor(
    private readonly dbWrite: Database,
    private readonly dbRead: Database = dbWrite,
  ) {}

  async create(input: ApiKeyCreateInput) {
    const [row] = await this.dbWrite.insert(apiKeys).values({
      user_id: input.user_id,
      name: input.name,
      keyHash: input.keyHash,
      guild_id: input.guild_id,
      accessMode: input.accessMode,
      tournamentIds: input.tournamentIds,
      scopes: [],
    }).returning({ id: apiKeys.id });
    if (!row) throw new Error('Failed to create API key');
    return row;
  }

  async listByUser(user_id: number) {
    const rows = await this.dbRead.select(apiKeySelect).from(apiKeys).where(eq(apiKeys.user_id, user_id));
    return rows.map(mapApiKey);
  }

  async findByHash(keyHash: string) {
    const [row] = await this.dbRead.select(apiKeySelect).from(apiKeys)
      .where(eq(apiKeys.keyHash, keyHash)).limit(1);
    return row ? mapApiKey(row) : undefined;
  }

  async touchLastUsed(id: number) {
    await this.dbWrite.update(apiKeys)
      .set({ lastUsedAt: new Date(), updatedAt: new Date() })
      .where(eq(apiKeys.id, id));
  }

  async revoke(id: number, user_id: number) {
    const [row] = await this.dbWrite.update(apiKeys)
      .set({ revoked: true, updatedAt: new Date() })
      .where(and(eq(apiKeys.id, id), eq(apiKeys.user_id, user_id)))
      .returning(apiKeySelect);
    return row ? mapApiKey(row) : undefined;
  }
}
