import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  apiKeys, billingActions, clientTokens, entitlements, platformMembers, players, staffMembers, supportTickets, teamInvites, teams,
  users, type Database,
} from '@osutourney/database';
import type {
  ApiKeyAccessMode,
  ApiKeyCreateInput,
  ApiKeyRepository,
  ApiKeyRow,
  ClientTokenCreateInput,
  ClientTokenRepository,
  ClientTokenRow,
  DiscordUserInput,
  OsuUserInput,
  User,
  UserPreferencesPatch,
  UserRepository,
} from '../domain/index.js';

function asProfile(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Merges top-level keys in SQL so concurrent profile writers never drop each other's keys. */
function mergeProfile(values: Record<string, unknown>) {
  return sql`coalesce(${users.profile}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`;
}

function osuProfile(input: OsuUserInput): Record<string, unknown> {
  return {
    osuIdentity: {
      username: input.username,
      avatarUrl: input.avatarUrl ?? null,
      countryCode: input.countryCode ?? null,
    },
    ...(input.tokens ? { osuTokens: input.tokens } : {}),
  };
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

  // Identity lookups use the primary: a lagging replica would create duplicate accounts.
  async findByOsuId(osuId: string): Promise<User | undefined> {
    const [row] = await this.dbWrite.select().from(users).where(eq(users.osuId, osuId)).limit(1);
    return row ? mapUser(row) : undefined;
  }

  async findByDiscordId(discordId: string): Promise<User | undefined> {
    const [row] = await this.dbWrite.select().from(users).where(eq(users.discordId, discordId)).limit(1);
    return row ? mapUser(row) : undefined;
  }

  async upsertOsu(input: OsuUserInput): Promise<User> {
    const existing = await this.findByOsuId(input.osuId);
    if (!existing) {
      const [created] = await this.dbWrite.insert(users).values({
        osuId: input.osuId,
        username: input.username,
        avatarUrl: input.avatarUrl ?? null,
        countryCode: input.countryCode ?? null,
        profile: osuProfile(input),
      }).onConflictDoNothing({ target: users.osuId }).returning();
      if (created) return mapUser(created);
    }
    const owner = existing ?? await this.findByOsuId(input.osuId);
    const updated = owner && await this.linkOsu(owner.id, input);
    if (!updated) throw new Error('Failed to save osu! user');
    return updated;
  }

  async linkOsu(id: number, input: OsuUserInput): Promise<User | undefined> {
    const [existing] = await this.dbWrite.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) return undefined;
    // The osu! name takes over the display fields; keep the Discord name old accounts stored there.
    const keepDiscord = existing.discordId && !asProfile(existing.profile).discordIdentity
      ? { discordIdentity: { username: existing.username, avatarUrl: existing.avatarUrl } }
      : {};
    const [row] = await this.dbWrite.update(users).set({
      osuId: input.osuId,
      username: input.username,
      avatarUrl: input.avatarUrl ?? null,
      countryCode: input.countryCode ?? existing.countryCode,
      profile: mergeProfile({ ...keepDiscord, ...osuProfile(input) }),
      updatedAt: new Date(),
    }).where(eq(users.id, id)).returning();
    return row ? mapUser(row) : undefined;
  }

  async linkDiscord(id: number, input: DiscordUserInput): Promise<User | undefined> {
    const [row] = await this.dbWrite.update(users).set({
      discordId: input.discordId,
      profile: mergeProfile(input.profile ?? {}),
      updatedAt: new Date(),
    }).where(eq(users.id, id)).returning();
    return row ? mapUser(row) : undefined;
  }

  async saveDiscordTokens(id: number, tokens: Record<string, unknown>): Promise<void> {
    await this.dbWrite.update(users)
      .set({ profile: mergeProfile({ discordTokens: tokens }), updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async hasActivity(id: number): Promise<boolean> {
    const db = this.dbWrite;
    const found = await Promise.all([
      db.select({ id: players.id }).from(players).where(eq(players.user_id, id)).limit(1),
      db.select({ id: staffMembers.id }).from(staffMembers).where(eq(staffMembers.user_id, id)).limit(1),
      db.select({ id: teams.id }).from(teams).where(eq(teams.captain_id, id)).limit(1),
      db.select({ id: teamInvites.id }).from(teamInvites).where(eq(teamInvites.user_id, id)).limit(1),
      db.select({ id: platformMembers.id }).from(platformMembers).where(eq(platformMembers.user_id, id)).limit(1),
      db.select({ id: entitlements.id }).from(entitlements).where(eq(entitlements.user_id, id)).limit(1),
      db.select({ id: billingActions.id }).from(billingActions).where(eq(billingActions.user_id, id)).limit(1),
      db.select({ id: supportTickets.id }).from(supportTickets).where(eq(supportTickets.user_id, id)).limit(1),
    ]);
    return found.some((rows) => rows.length > 0);
  }

  async moveOsuIdentity(fromId: number, toId: number, discord: DiscordUserInput): Promise<User | undefined> {
    return this.dbWrite.transaction(async (tx) => {
      const [source] = await tx.select().from(users).where(eq(users.id, fromId)).for('update').limit(1);
      const [target] = await tx.select().from(users)
        .where(and(eq(users.id, toId), isNull(users.osuId))).for('update').limit(1);
      if (!source?.osuId || !target) return undefined;
      const { osuIdentity, osuTokens, ...rest } = asProfile(source.profile);
      // Release the unique osu! id before the target takes it.
      await tx.update(users).set({
        osuId: null,
        disabled: true,
        profile: { ...rest, replacedByUserId: toId },
        updatedAt: new Date(),
      }).where(eq(users.id, fromId));
      const [row] = await tx.update(users).set({
        osuId: source.osuId,
        username: source.username,
        avatarUrl: source.avatarUrl,
        countryCode: source.countryCode ?? target.countryCode,
        profile: mergeProfile({ osuIdentity, osuTokens, ...discord.profile }),
        updatedAt: new Date(),
      }).where(eq(users.id, toId)).returning();
      return row ? mapUser(row) : undefined;
    });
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

const clientTokenSelect = {
  id: clientTokens.id,
  name: clientTokens.name,
  prefixHint: clientTokens.prefixHint,
  tournamentIds: clientTokens.tournamentIds,
  allowedOrigins: clientTokens.allowedOrigins,
  created_by: clientTokens.created_by,
  lastUsedAt: clientTokens.lastUsedAt,
  expiresAt: clientTokens.expiresAt,
  revoked: clientTokens.revoked,
  createdAt: clientTokens.createdAt,
};

function numberList(value: unknown): number[] | null {
  return Array.isArray(value) ? value.map(Number).filter((id) => Number.isInteger(id) && id > 0) : null;
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : null;
}

function mapClientToken(row: {
  id: number;
  name: string;
  prefixHint: string;
  tournamentIds: unknown;
  allowedOrigins: unknown;
  created_by: number | null;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revoked: boolean;
  createdAt: Date;
}): ClientTokenRow {
  return {
    ...row,
    tournamentIds: numberList(row.tournamentIds),
    allowedOrigins: stringList(row.allowedOrigins),
  };
}

export class DrizzleClientTokenRepository implements ClientTokenRepository {
  constructor(
    private readonly dbWrite: Database,
    private readonly dbRead: Database = dbWrite,
  ) {}

  async create(input: ClientTokenCreateInput) {
    const [row] = await this.dbWrite.insert(clientTokens).values({
      name: input.name,
      tokenHash: input.tokenHash,
      prefixHint: input.prefixHint,
      tournamentIds: input.tournamentIds,
      allowedOrigins: input.allowedOrigins,
      created_by: input.created_by,
      expiresAt: input.expiresAt,
    }).returning(clientTokenSelect);
    if (!row) throw new Error('Failed to create client token');
    return mapClientToken(row);
  }

  async list() {
    const rows = await this.dbRead.select(clientTokenSelect).from(clientTokens)
      .orderBy(desc(clientTokens.createdAt));
    return rows.map(mapClientToken);
  }

  async findByHash(tokenHash: string) {
    const [row] = await this.dbRead.select(clientTokenSelect).from(clientTokens)
      .where(eq(clientTokens.tokenHash, tokenHash)).limit(1);
    return row ? mapClientToken(row) : undefined;
  }

  async touchLastUsed(id: number) {
    await this.dbWrite.update(clientTokens)
      .set({ lastUsedAt: new Date(), updatedAt: new Date() })
      .where(eq(clientTokens.id, id));
  }

  async revoke(id: number) {
    const [row] = await this.dbWrite.update(clientTokens)
      .set({ revoked: true, updatedAt: new Date() })
      .where(and(eq(clientTokens.id, id), eq(clientTokens.revoked, false)))
      .returning(clientTokenSelect);
    return row ? mapClientToken(row) : undefined;
  }
}
