import { usersById } from './sources.js';
import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import type { CreateTeamDto, UpdateTeamDto } from '@osutourney/contracts';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterBlock } from '@osutourney/contracts/roster-rules';
import { editions, matches, players, teams, type DbPair } from '@osutourney/database';
import { and, asc, count, eq, isNull, ne } from 'drizzle-orm';
import { asJson, playerPp, normalizeTeamInput, RosterError, type RosterOverride, type Tx } from './roster-support.js';

/** Teams of an edition, their players and the room left in them. */
export class RosterTeams {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly sources: RosterSources,
  ) {}

  async requireTeam(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    return team;
  }

  async playerOf(edition_id: number, user_id: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    return player;
  }

  async assertWithoutTeam(edition_id: number, user_id: number) {
    if ((await this.playerOf(edition_id, user_id))?.team_id != null) {
      throw new RosterError('That player already belongs to a team', 'DUPLICATE');
    }
  }

  /** Players manage their own teams only while registration is open and the edition lets them. */
  async assertPlayersFormTeams(edition_id: number) {
    const edition = await this.sources.edition(edition_id);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (edition.status !== 'registration') {
      throw new RosterError('Edition registrations are closed', 'REGISTRATIONS_CLOSED');
    }
    if (normalizeTeamFormationMode(edition.teamFormationMode) !== 'players') {
      throw new RosterError('Teams are staff-managed in this edition', 'FORBIDDEN');
    }
    return edition;
  }

  async getPlayer(id: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, id)).limit(1);
    return player;
  }

  async getTeam(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    return team;
  }

  /** Logged-in user's roster presence in an edition (portal My team). */
  async getMeInEdition(editionId: number, userId: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId)))
      .limit(1);
    if (!player) {
      return {
        player: null,
        team: null,
        isCaptain: false,
        isEditor: false,
        teammates: [] as unknown[],
      };
    }
    const team = player.team_id ? await this.getTeam(player.team_id) : null;
    const teammates = player.team_id
      ? await this.db.dbRead.select().from(players).where(eq(players.team_id, player.team_id))
      : [];
    const editorIds = Array.isArray(team?.editorPlayerIds)
      ? (team.editorPlayerIds as unknown[]).map(Number)
      : [];
    return {
      player,
      team,
      isCaptain: team?.captain_id === userId,
      isEditor: editorIds.includes(player.id) || team?.captain_id === userId,
      teammates,
    };
  }

  async listPlayers(edition_id: number, withoutTeam = false) {
    const where = withoutTeam
      ? and(eq(players.edition_id, edition_id), isNull(players.team_id))
      : eq(players.edition_id, edition_id);
    const entries = await this.db.dbRead
      .select({
        id: players.id,
        edition_id: players.edition_id,
        user_id: players.user_id,
        team_id: players.team_id,
        division_id: players.division_id,
        division_assigned_by: players.division_assigned_by,
        division_assigned_at: players.division_assigned_at,
        division_assignment_reason: players.division_assignment_reason,
        division_assignment_source: players.division_assignment_source,
        status: players.status,
        rank: players.rank,
        bws: players.bws,
        rating: players.rating,
        tier: players.tier,
        badge: players.badge,
        isReserve: players.isReserve,
        country: players.country,
        timezone: players.timezone,
        profile: players.profile,
        joinedAt: players.joinedAt,
        createdAt: players.createdAt,
        updatedAt: players.updatedAt,
      })
      .from(players)
      .where(where)
      .orderBy(asc(players.createdAt));
    const people = await usersById(this.sources, entries.map((entry) => entry.user_id));
    const rows = entries.flatMap((entry) => {
      const user = people.get(entry.user_id);
      return user ? [{
        ...entry,
        username: user.username,
        osuId: user.osuId,
        avatarUrl: user.avatarUrl,
        countryCode: user.countryCode,
        userProfile: user.profile,
      }] : [];
    });

    // Bancho invite/addref need osu! username; `username` is Discord/platform.
    return rows.map((row) => {
      const userProfile =
        row.userProfile !== null && typeof row.userProfile === 'object' && !Array.isArray(row.userProfile)
          ? (row.userProfile as Record<string, unknown>)
          : {};
      const osu =
        userProfile.osuIdentity !== null
        && typeof userProfile.osuIdentity === 'object'
        && !Array.isArray(userProfile.osuIdentity)
          ? (userProfile.osuIdentity as Record<string, unknown>)
          : {};
      const playerProfile = asJson(row.profile);
      const coverUrl =
        (typeof playerProfile.coverUrl === 'string' && playerProfile.coverUrl) ||
        (typeof osu.coverUrl === 'string' && osu.coverUrl) ||
        null;
      const { userProfile: _userProfile, ...rest } = row;
      return {
        ...rest,
        osuUsername:
          typeof osu.username === 'string' && osu.username.trim()
            ? osu.username.trim()
            : null,
        coverUrl,
        banner: coverUrl,
        pp: playerPp(playerProfile),
      };
    });
  }

  async rosterSize(teamId: number): Promise<number> {
    const [row] = await this.db.dbRead.select({ total: count() }).from(players).where(eq(players.team_id, teamId));
    return Number(row?.total ?? 0);
  }

  /** Locks the team, so two players cannot take the last spot at once. */
  async assertTeamHasRoom(tx: Tx, teamId: number, playerId: number, tier: string | null | undefined) {
    const [team] = await tx.select({ edition_id: teams.edition_id }).from(teams)
      .where(eq(teams.id, teamId)).limit(1).for('update');
    const row = team?.edition_id == null ? undefined : await this.sources.edition(team.edition_id, true);
    if (!row) return;
    const members = await tx.select({ tier: players.tier }).from(players)
      .where(and(eq(players.team_id, teamId), ne(players.id, playerId)));
    const block = rosterBlock(row, members.map((member) => member.tier), tier);
    if (block) throw new RosterError(block.message, block.code);
  }

  async assignToTeam(playerId: number, teamId: number, isReserve = false, override: RosterOverride = {}) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (!team) throw new RosterError('Team not found', 'NOT_FOUND');
    if (team.edition_id == null) {
      throw new RosterError('Cannot assign competition players to a standalone practice team', 'INVALID');
    }
    if (player.edition_id !== team.edition_id) throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
    if (player.team_id === teamId && player.isReserve === isReserve) return player;
    if (override.force && !override.reason) {
      throw new RosterError('A reason is required to exceed the roster size', 'INVALID');
    }
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      if (!override.force && player.team_id !== teamId) await this.assertTeamHasRoom(tx, teamId, playerId, player.tier);
      if (override.onlyIfFree) {
        // Joining on their own never moves a player: two invites accepted at once take one.
        const [current] = await tx.select({ team_id: players.team_id }).from(players)
          .where(eq(players.id, playerId)).limit(1).for('update');
        if (current?.team_id != null && current.team_id !== teamId) {
          throw new RosterError('That player already belongs to a team', 'DUPLICATE');
        }
      }
      return tx.update(players)
        .set({ team_id: teamId, isReserve, updatedAt: new Date() })
        .where(eq(players.id, playerId)).returning();
    });
    await this.audit({
      action: 'player.assign',
      entityType: 'player',
      entityId: String(playerId),
      before: player,
      after: updated,
      ...(override.force ? { metadata: { edition_id: team.edition_id, forced: true, reason: override.reason } } : {}),
    });
    return updated;
  }

  async releaseFromTeam(playerId: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (!player.team_id && !player.isReserve) return player;
    const [updated] = await this.db.dbWrite.update(players)
      .set({ team_id: null, isReserve: false, updatedAt: new Date() })
      .where(eq(players.id, playerId)).returning();
    await this.audit({ action: 'player.release', entityType: 'player', entityId: String(playerId), before: player, after: updated });
    return updated;
  }

  async createTeam(input: CreateTeamDto) {
    const values = normalizeTeamInput(input);
    const [created] = await this.db.dbWrite.insert(teams).values(values as typeof teams.$inferInsert).returning();
    if (!created) throw new RosterError('Team could not be created');
    await this.audit({ action: 'team.create', entityType: 'team', entityId: String(created.id), after: created });
    return created;
  }

  async updateTeam(id: number, input: UpdateTeamDto) {
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw new RosterError('Team not found', 'NOT_FOUND');
    if (Object.keys(input).length === 0) return before;
    const values = normalizeTeamInput(input);
    const [updated] = await this.db.dbWrite.update(teams)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(teams.id, id)).returning();
    await this.audit({ action: 'team.update', entityType: 'team', entityId: String(id), before, after: updated });
    return updated;
  }

  async deleteTeam(id: number) {
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) return false;
    // Deleting cascades to scores and unlinks the matches: history of a team that played stays.
    if (await this.sources.teamHasHistory(id)) throw new RosterError('A team with played matches cannot be deleted', 'INVALID_STATE');
    await this.db.dbWrite.delete(teams).where(eq(teams.id, id));
    await this.audit({ action: 'team.delete', entityType: 'team', entityId: String(id), before });
    return true;
  }

  async listTeamsByEdition(edition_id: number) {
    const rows = await this.db.dbRead
      .select({
        id: teams.id,
        edition_id: teams.edition_id,
        franchise_id: teams.franchise_id,
        captain_id: teams.captain_id,
        division_id: teams.division_id,
        division_assigned_by: teams.division_assigned_by,
        division_assigned_at: teams.division_assigned_at,
        division_assignment_reason: teams.division_assignment_reason,
        division_assignment_source: teams.division_assignment_source,
        name: teams.name,
        logoUrl: teams.logoUrl,
        status: teams.status,
        source: teams.source,
        seed: teams.seed,
        averageRank: teams.averageRank,
        countries: teams.countries,
        editorPlayerIds: teams.editorPlayerIds,
        settings: teams.settings,
        createdAt: teams.createdAt,
        updatedAt: teams.updatedAt,
      })
      .from(teams)
      .where(eq(teams.edition_id, edition_id))
      .orderBy(asc(teams.createdAt));
    const captains = await usersById(this.sources, rows.map((row) => row.captain_id));
    return rows.map((row) => {
      const captain = row.captain_id == null ? undefined : captains.get(row.captain_id);
      return {
        ...row,
        captainUsername: captain?.username ?? null,
        captainAvatarUrl: captain?.avatarUrl ?? null,
        captainOsuId: captain?.osuId ?? null,
      };
    });
  }
}
