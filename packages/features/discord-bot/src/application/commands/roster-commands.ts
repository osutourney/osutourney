import type { DiscordBotData } from '../../sources.js';
import { setupRoleIds } from '../member-role-sync.js';
import { DiscordGuildService } from '../guild-service.js';

import type { DiscordBotActions } from '../actions.js';
import { assignDiscordRoles, discordRoleIdForKey } from '../edition-role-sync.js';
import { type InteractionOption, type DiscordInteraction, say, required, option } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** Registration, teams and their Discord roles. */
export class RosterCommands {
  constructor(
    private readonly actions: DiscordBotActions,
    private readonly sources: DiscordBotData,
    private readonly botToken = '',
    private readonly access: BotAccess,
  ) {}

  async register(input: DiscordInteraction) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const existing = await this.sources.editionPlayer(edition.id, user.id);
    if (existing) return say((t) => t.alreadyRegistered(edition.name));
    await this.actions.registerPlayer(edition.id, user.id);
    await this.syncPlayerDiscordRole(input.guild_id, edition, user);
    return say((t) => t.registered(user.username, edition.name));
  }

  async teamList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.sources.editionTeams(edition.id);
    if (rows.length === 0) return say((t) => t.empty.teams);
    return say(() => rows.map((team) => `${team.seed ? `#${team.seed} ` : ''}**${team.name}**`).join('\n'));
  }

  async teamGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const team = await this.sources.team(id);
    if (team?.edition_id !== edition.id) return say((t) => t.notFound.team);
    return say((t) => `**${team.name}** · ${t.seed} ${team.seed ?? '—'} · \`${team.id}\``);
  }

  async teamCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const name = String(option(options, 'name') ?? '');
    if (!name) return required('name');
    const memberNames = String(option(options, 'members') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
    const team = await this.actions.createTeam(edition.id, user.id, { name, memberNames });
    if (input.guild_id) await this.syncTeamDiscordRole(input.guild_id, edition, team, user);
    return say((t) => t.teamCreated(team.name, team.id, memberNames.length > 0));
  }

  async teamInvite(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const member = String(option(options, 'player') ?? '').trim();
    if (!member) return required('player');
    await this.actions.invitePlayer(edition.id, user.id, member);
    return say((t) => t.inviteSent(member));
  }

  async teamJoin(input: DiscordInteraction, teamId: number) {
    if (!teamId) return required('id');
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const invite = await this.actions.requestToJoin(edition.id, user.id, teamId);
    return say((t) => (invite?.status === 'accepted' ? t.joinedTeam : t.joinRequestSent));
  }

  async playerGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const byId = await this.sources.player(id);
    // The option takes the id of the player or of their account.
    const player = byId?.edition_id === edition.id ? byId : await this.sources.editionPlayer(edition.id, id);
    if (!player) return say((t) => t.notFound.player);
    const [entry] = await this.withNames([player]);
    if (!entry) return say((t) => t.notFound.player);
    return say((t) => `**${entry.user.username}** · ${entry.team?.name ?? t.freeAgent} · ${t.status(player.status)}`);
  }

  async rosterList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.withNames(await this.sources.editionPlayers(edition.id));
    if (rows.length === 0) return say((t) => t.empty.players);
    return say((t) => rows.map(({ player, user, team }) =>
      `**${user.username}** · ${team?.name ?? t.freeAgent} · ${t.status(player.status)}`).join('\n'));
  }

  private async withNames<T extends { user_id: number; team_id: number | null }>(players: T[]) {
    const [users, teams] = await Promise.all([
      this.sources.users(players.map((player) => player.user_id)),
      this.sources.teams(players.flatMap((player) => (player.team_id == null ? [] : [player.team_id]))),
    ]);
    return players.flatMap((player) => {
      const user = users.find((row) => row.id === player.user_id);
      return user ? [{ player, user, team: teams.find((row) => row.id === player.team_id) }] : [];
    });
  }

  private guildApi() {
    return this.botToken ? new DiscordGuildService(this.botToken) : null;
  }

  private async syncPlayerDiscordRole(
    guildId: string | undefined,
    edition: { settings?: unknown },
    user: { discordId?: string | null },
  ) {
    if (!guildId || !user.discordId) return;
    const guild = this.guildApi();
    if (!guild) return;
    const settings = readEditionSettings(edition.settings);
    const setup = settings.discordSetup && typeof settings.discordSetup === 'object'
      ? settings.discordSetup as Record<string, unknown>
      : {};
    const roleId = discordRoleIdForKey(setup, 'player');
    if (!roleId) return;
    await assignDiscordRoles(guild, guildId, user.discordId, [roleId]);
  }

  private async syncTeamDiscordRole(
    guildId: string,
    edition: { settings?: unknown },
    team: { id: number; name: string },
    user: { discordId?: string | null },
  ) {
    const guild = this.guildApi();
    if (!guild || !setupRoleIds(edition.settings).size) return;
    const created = await guild.createRole(guildId, { name: team.name, mentionable: false });
    if (!created) return;
    const roleId = await this.sources.claimTeamRole(team.id, created);
    if (roleId !== created) await guild.deleteRole(guildId, created);
    if (!roleId) return;
    if (user.discordId) await assignDiscordRoles(guild, guildId, user.discordId, [roleId]);
  }
}
