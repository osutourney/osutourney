import { Inject, Injectable } from '@nestjs/common';
import {
  assignDiscordRoles,
  discordRoleIdForKey,
  discordRoleIdsForStaffRoles,
  DiscordGuildService,
  removeDiscordRoles,
  teamDiscordRoleId,
  withTeamDiscordRoleId,
} from '@osutourney/discord-bot';
import { editions, players, teams, tournaments, users, type Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import { loadEnv } from '@osutourney/config';
import { and, eq } from 'drizzle-orm';
import { DB_READ, DB_WRITE } from '../data.module.js';

const log = createLogger('api:discord-role-sync', loadEnv().LOG_LEVEL);

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

@Injectable()
export class DiscordRoleSyncService {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
    private readonly guild: DiscordGuildService,
  ) {}

  private async editionContext(editionId: number) {
    const [row] = await this.dbRead.select({
      edition: editions,
      guildId: tournaments.guild_id,
    }).from(editions)
      .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
      .where(eq(editions.id, editionId))
      .limit(1);
    if (!row?.guildId) return null;
    const setup = asObject(asObject(row.edition.settings).discordSetup);
    return { guildId: row.guildId, setup, edition: row.edition };
  }

  private async discordIdForUser(userId: number) {
    const [user] = await this.dbRead.select({ discordId: users.discordId })
      .from(users).where(eq(users.id, userId)).limit(1);
    return user?.discordId ?? null;
  }

  async syncStaffRoles(input: {
    editionId: number
    userId: number
    roles: readonly string[]
    assign: boolean
  }) {
    try {
      const ctx = await this.editionContext(input.editionId);
      if (!ctx) return;
      const roleIds = discordRoleIdsForStaffRoles(ctx.setup, input.roles);
      const discordId = await this.discordIdForUser(input.userId);
      if (input.assign) {
        await assignDiscordRoles(this.guild, ctx.guildId, discordId, roleIds);
      } else {
        await removeDiscordRoles(this.guild, ctx.guildId, discordId, roleIds);
      }
    } catch (error) {
      log.warn('staff discord role sync skipped', {
        editionId: input.editionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async syncPlayerRole(editionId: number, userId: number) {
    try {
      const ctx = await this.editionContext(editionId);
      if (!ctx) return;
      const roleId = discordRoleIdForKey(ctx.setup, 'player');
      if (!roleId) return;
      const discordId = await this.discordIdForUser(userId);
      await assignDiscordRoles(this.guild, ctx.guildId, discordId, [roleId]);
    } catch (error) {
      log.warn('player discord role sync skipped', {
        editionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async ensureTeamRole(teamId: number) {
    try {
      const [team] = await this.dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (!team?.edition_id) return null;
      const ctx = await this.editionContext(team.edition_id);
      if (!ctx) return null;
      let roleId = teamDiscordRoleId(team.settings);
      if (!roleId) {
        roleId = await this.guild.createRole(ctx.guildId, { name: team.name, mentionable: false });
        if (!roleId) return null;
        await this.dbWrite.update(teams).set({
          settings: withTeamDiscordRoleId(team.settings, roleId),
          updatedAt: new Date(),
        }).where(eq(teams.id, teamId));
      }
      return { guildId: ctx.guildId, roleId, editionId: team.edition_id };
    } catch (error) {
      log.warn('team discord role ensure skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async renameTeamRole(teamId: number, name: string) {
    try {
      const [team] = await this.dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (!team?.edition_id) return;
      const roleId = teamDiscordRoleId(team.settings);
      if (!roleId) return;
      const ctx = await this.editionContext(team.edition_id);
      if (!ctx) return;
      await this.guild.renameRole(ctx.guildId, roleId, name);
    } catch (error) {
      log.warn('team discord role rename skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async deleteTeamRole(teamId: number, settings: unknown, editionId: number | null | undefined) {
    try {
      if (!editionId) return;
      const roleId = teamDiscordRoleId(settings);
      if (!roleId) return;
      const ctx = await this.editionContext(editionId);
      if (!ctx) return;
      await this.guild.deleteRole(ctx.guildId, roleId);
    } catch (error) {
      log.warn('team discord role delete skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async assignTeamRoleToUser(teamId: number, userId: number) {
    try {
      const ensured = await this.ensureTeamRole(teamId);
      if (!ensured) return;
      const discordId = await this.discordIdForUser(userId);
      await assignDiscordRoles(this.guild, ensured.guildId, discordId, [ensured.roleId]);
    } catch (error) {
      log.warn('team discord member role skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async assignTeamRoleToCaptain(teamId: number) {
    const [team] = await this.dbRead.select({ captain_id: teams.captain_id })
      .from(teams).where(eq(teams.id, teamId)).limit(1);
    if (team?.captain_id != null) await this.assignTeamRoleToUser(teamId, team.captain_id);
  }

  async assignTeamRoleToMembers(teamId: number) {
    const members = await this.dbRead.select({ user_id: players.user_id })
      .from(players).where(and(eq(players.team_id, teamId)));
    for (const member of members) {
      await this.assignTeamRoleToUser(teamId, member.user_id);
    }
  }
}
