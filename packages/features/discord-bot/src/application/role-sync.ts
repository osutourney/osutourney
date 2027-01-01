import { createLogger } from '@osutourney/observability';
import {
  assignDiscordRoles,
  discordRoleIdForKey,
  discordRoleIdsForStaffRoles,
  removeDiscordRoles,
  teamDiscordRoleId,
} from './edition-role-sync.js';
import { setupRoleIds } from './member-role-sync.js';
import { DiscordUnavailableError, type DiscordGuildService } from './guild-service.js';
import type { RoleSyncSources } from '../sources.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

const log = createLogger('discord-role-sync');

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Keeps the roles of the Discord server in step with the rosters. Failures are logged, except the ones worth retrying. */
export class DiscordRoleSync {
  constructor(
    private readonly sources: RoleSyncSources,
    private readonly guild: DiscordGuildService,
  ) {}

  private async editionContext(editionId: number) {
    const row = await this.sources.edition(editionId);
    if (!row?.guildId) return null;
    const setup = asObject(readEditionSettings(row.settings).discordSetup);
    return { guildId: row.guildId, setup };
  }

  private async discordIdForUser(userId: number) {
    return this.sources.discordId(userId);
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
      if (error instanceof DiscordUnavailableError) throw error;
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
      if (error instanceof DiscordUnavailableError) throw error;
      log.warn('player discord role sync skipped', {
        editionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async ensureTeamRole(teamId: number) {
    try {
      const team = await this.sources.team(teamId);
      if (!team?.edition_id) return null;
      const ctx = await this.editionContext(team.edition_id);
      if (!ctx) return null;
      let roleId = teamDiscordRoleId(team.settings);
      if (!roleId) {
        // Linking a server alone creates nothing: only once the host has applied the setup.
        if (!setupRoleIds({ discordSetup: ctx.setup }).size) return null;
        const created = await this.guild.createRole(ctx.guildId, { name: team.name, mentionable: false });
        if (!created) return null;
        roleId = await this.sources.claimTeamRole(teamId, created);
        // Someone else gave the team its role meanwhile: ours is one too many.
        if (roleId !== created) await this.guild.deleteRole(ctx.guildId, created);
        if (!roleId) return null;
      }
      return { guildId: ctx.guildId, roleId, editionId: team.edition_id };
    } catch (error) {
      if (error instanceof DiscordUnavailableError) throw error;
      log.warn('team discord role ensure skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async renameTeamRole(teamId: number, name: string) {
    try {
      const team = await this.sources.team(teamId);
      if (!team?.edition_id) return;
      const roleId = teamDiscordRoleId(team.settings);
      if (!roleId) return;
      const ctx = await this.editionContext(team.edition_id);
      if (!ctx) return;
      await this.guild.renameRole(ctx.guildId, roleId, name);
    } catch (error) {
      if (error instanceof DiscordUnavailableError) throw error;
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
      if (error instanceof DiscordUnavailableError) throw error;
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
      if (error instanceof DiscordUnavailableError) throw error;
      log.warn('team discord member role skipped', {
        teamId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async assignTeamRoleToMembers(teamId: number) {
    for (const userId of await this.sources.teamMemberUserIds(teamId)) {
      await this.assignTeamRoleToUser(teamId, userId);
    }
  }
}
