import { updateTeam } from '@osutourney/roster';
import { DiscordGuildService } from '../guild-service.js';
import { players, teams, users, type Database } from '@osutourney/database';
import { and, asc, eq } from 'drizzle-orm';
import type { DiscordBotActions } from '../actions.js';
import { assignDiscordRoles, discordRoleIdForKey, withTeamDiscordRoleId } from '../edition-role-sync.js';
import { type InteractionOption, type DiscordInteraction, say, required, option } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** Registration, teams and their Discord roles. */
export class RosterCommands {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly botToken = '',
    private readonly access: BotAccess,
  ) {}

  async register(input: DiscordInteraction) {
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const edition = await this.access.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const [existing] = await this.db.select().from(players)
      .where(and(eq(players.edition_id, edition.id), eq(players.user_id, user.id))).limit(1);
    if (existing) return say((t) => t.alreadyRegistered(edition.name));
    await this.actions.registerPlayer(edition.id, user.id);
    await this.syncPlayerDiscordRole(input.guild_id, edition, user);
    return say((t) => t.registered(user.username, edition.name));
  }

  async teamList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(teams).where(eq(teams.edition_id, edition.id)).orderBy(asc(teams.seed));
    if (rows.length === 0) return say((t) => t.empty.teams);
    return say(() => rows.map((team) => `${team.seed ? `#${team.seed} ` : ''}**${team.name}**`).join('\n'));
  }

  async teamGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [team] = await this.db.select().from(teams)
      .where(and(eq(teams.id, id), eq(teams.edition_id, edition.id))).limit(1);
    if (!team) return say((t) => t.notFound.team);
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
    if (input.guild_id) await this.syncTeamDiscordRole(input.guild_id, team, user);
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

  async playerGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [row] = await this.db.select({ player: players, user: users, team: teams }).from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .leftJoin(teams, eq(players.team_id, teams.id))
      .where(and(
        eq(players.edition_id, edition.id),
        eq(players.id, id),
      )).limit(1);
    if (!row) {
      const [byUser] = await this.db.select({ player: players, user: users, team: teams }).from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .leftJoin(teams, eq(players.team_id, teams.id))
        .where(and(eq(players.edition_id, edition.id), eq(players.user_id, id))).limit(1);
      if (!byUser) return say((t) => t.notFound.player);
      return say((t) => `**${byUser.user.username}** · ${byUser.team?.name ?? t.freeAgent} · ${t.status(byUser.player.status)}`);
    }
    return say((t) => `**${row.user.username}** · ${row.team?.name ?? t.freeAgent} · ${t.status(row.player.status)}`);
  }

  async rosterList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({ player: players, user: users, team: teams }).from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .leftJoin(teams, eq(players.team_id, teams.id))
      .where(eq(players.edition_id, edition.id));
    if (rows.length === 0) return say((t) => t.empty.players);
    return say((t) => rows.map(({ player, user, team }) =>
      `**${user.username}** · ${team?.name ?? t.freeAgent} · ${t.status(player.status)}`).join('\n'));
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
    const settings = edition.settings && typeof edition.settings === 'object' && !Array.isArray(edition.settings)
      ? edition.settings as Record<string, unknown>
      : {};
    const setup = settings.discordSetup && typeof settings.discordSetup === 'object'
      ? settings.discordSetup as Record<string, unknown>
      : {};
    const roleId = discordRoleIdForKey(setup, 'player');
    if (!roleId) return;
    await assignDiscordRoles(guild, guildId, user.discordId, [roleId]);
  }

  private async syncTeamDiscordRole(
    guildId: string,
    team: { id: number; name: string; settings?: unknown },
    user: { discordId?: string | null },
  ) {
    const guild = this.guildApi();
    if (!guild) return;
    const roleId = await guild.createRole(guildId, { name: team.name, mentionable: false });
    if (!roleId) return;
    await updateTeam(this.db, team.id, { settings: withTeamDiscordRoleId(team.settings, roleId) });
    if (user.discordId) await assignDiscordRoles(guild, guildId, user.discordId, [roleId]);
  }
}
