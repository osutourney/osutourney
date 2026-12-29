import type { AuditRecorder } from '@osutourney/audit';
import type { RegisterPlayerDto, UpdatePlayerDto } from '@osutourney/contracts';
import { derivePlayerStats, readRosterRules } from '@osutourney/contracts/roster-rules';
import { editions, players, teams, users, type DbPair } from '@osutourney/database';
import { and, eq, sql } from 'drizzle-orm';
import { buildPlayerUpdatePatch, RosterError } from './roster-support.js';
import type { PlayerProfiles } from './player-profiles.js';
import type { RosterTeams } from './roster-teams.js';

/** Puts a player in an edition and changes their entry. */
export class PlayerRegistrar {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly profiles: PlayerProfiles,
    private readonly teams: RosterTeams,
  ) {}

  async registerPlayer(edition_id: number, user_id: number, extras: Omit<RegisterPlayerDto, 'edition_id' | 'user_id'> = {}) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (edition.status !== 'registration') throw new RosterError('Edition registrations are closed', 'REGISTRATIONS_CLOSED');

    const [existing] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    if (existing) throw new RosterError('Player is already registered', 'DUPLICATE');

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, user_id)).limit(1);
    const [created] = await this.db.dbWrite.insert(players).values({
      edition_id,
      user_id,
      country: extras.country ?? user?.countryCode ?? null,
      timezone: extras.timezone ?? user?.timezone ?? null,
      rank: extras.rank ?? null,
      status: 'registered',
    }).onConflictDoNothing({ target: [players.edition_id, players.user_id] }).returning();
    // A second click can pass the check above before the first one is saved.
    if (!created) throw new RosterError('Player is already registered', 'DUPLICATE');

    const enriched = await this.profiles.enrichPlayerFromOsu(created.id, user_id, user?.osuId, edition);
    const after = enriched ?? created;
    await this.audit({ action: 'player.register', entityType: 'player', entityId: String(created.id), after });
    return after;
  }

  /** Resolve osu! ids / usernames to platform user ids (excluding the captain). */
  async resolveMemberUserIds(keys: string[], captainUserId: number): Promise<number[]> {
    const ids: number[] = [];
    for (const key of keys) {
      let userId: number | undefined;
      let discordId: string | null | undefined;
      if (/^\d+$/.test(key)) {
        const [byOsuId] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
          .where(eq(users.osuId, key)).limit(1);
        userId = byOsuId?.id;
        discordId = byOsuId?.discordId;
      } else {
        const [byUsername] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
          .where(sql`lower(${users.username}) = lower(${key})`).limit(1);
        userId = byUsername?.id;
        discordId = byUsername?.discordId;
        if (userId == null) {
          const [byOsuName] = await this.db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
            .where(sql`lower(${users.profile}->'osuIdentity'->>'username') = lower(${key})`)
            .limit(1);
          userId = byOsuName?.id;
          discordId = byOsuName?.discordId;
        }
      }
      if (userId == null) {
        throw new RosterError(
          `Member "${key}" has no OsuTourney account yet — they must sign in first`,
          'NOT_FOUND',
        );
      }
      if (userId === captainUserId) continue;
      if (!discordId) {
        throw new RosterError(
          `Member "${key}" has no Discord linked — they must link it in Settings first`,
          'DISCORD_REQUIRED',
        );
      }
      if (!ids.includes(userId)) ids.push(userId);
    }
    return ids;
  }

  async updatePlayerStatus(id: number, status: string) {
    const [before] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    if (!before) throw new RosterError('Player not found', 'NOT_FOUND');
    if (before.status === status) return before;
    const [updated] = await this.db.dbWrite.update(players).set({ status, updatedAt: new Date() }).where(eq(players.id, id)).returning();
    await this.audit({ action: 'player.status', entityType: 'player', entityId: String(id), before, after: updated });
    return updated;
  }

  async updatePlayer(id: number, input: UpdatePlayerDto) {
    const [before] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    if (!before) throw new RosterError('Player not found', 'NOT_FOUND');
    if (Object.keys(input).length === 0) return before;
    if (input.team_id) {
      const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, input.team_id)).limit(1);
      if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
      if (team.edition_id !== before.edition_id) {
        throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
      }
    }
    const patch: Record<string, unknown> = {
      ...buildPlayerUpdatePatch(input, (before.profile as object) ?? {}),
      updatedAt: new Date(),
    };
    if (input.rank !== undefined || input.rating !== undefined || input.tier !== undefined) {
      const [edition] = await this.db.dbRead.select({ settings: editions.settings })
        .from(editions).where(eq(editions.id, before.edition_id)).limit(1);
      const rules = readRosterRules(edition?.settings);
      if (input.tier != null && !rules?.tiers.some((tier) => tier.name === input.tier)) {
        throw new RosterError(`This edition has no tier ${input.tier}`, 'INVALID');
      }
      const next = { ...before, ...patch };
      Object.assign(patch, derivePlayerStats(rules, next));
    }
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      if (input.team_id && input.team_id !== before.team_id) {
        await this.teams.assertTeamHasRoom(tx, input.team_id, id, ('tier' in patch ? patch.tier : before.tier) as string | null);
      }
      return tx.update(players).set(patch).where(eq(players.id, id)).returning();
    });
    await this.audit({ action: 'player.update', entityType: 'player', entityId: String(id), before, after: updated });
    return updated;
  }
}
