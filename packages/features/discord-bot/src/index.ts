export * from './bot-commands.catalog.js';
export * from './edition-role-sync.js';
export { verifyDiscordInteractionRequest } from './verify-interaction.js';
export { startDiscordPresence } from './presence.js';
export { StaleCache, type StaleCacheOptions } from './stale-cache.js';

import { createHash } from 'node:crypto';
import { StaleCache } from './stale-cache.js';

import { isEntitlementActive } from '@osutourney/billing';
import { buildEditionBrandingSnapshot, parseEntityId, withBrandingSnapshot } from '@osutourney/contracts';
import {
  auditLogs, bracketNodes, brackets, divisions, editions, entitlements, jobRuns, lobbies, mappools, matches, phases, players,
  rounds, scheduleRequests, staffMembers, teamInvites, teams, tournaments, users, type Database,
} from '@osutourney/database';
import {
  canTransitionEditionStatus,
  type EditionStatus,
} from '@osutourney/edition';
import { and, asc, desc, eq, or } from 'drizzle-orm';
import {
  assignDiscordRoles,
  discordRoleIdForKey,
  withTeamDiscordRoleId,
} from './edition-role-sync.js';
import {
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
} from '@osutourney/product';
import {
  botCommandCatalog, getBotCommandCatalog, listCatalogCommandPaths,
} from './bot-commands.catalog.js';

const guildHasActiveDonation = isEntitlementActive;

export {
  registerDiscordApplicationCommands,
  toDiscordRegistrationPayloads,
} from './bot-commands.catalog.js';

type InteractionOption = { name: string; value?: string | number; options?: InteractionOption[] };
export type DiscordInteraction = {
  type: number;
  guild_id?: string;
  member?: { user?: { id?: string } };
  user?: { id?: string };
  data?: { name?: string; options?: InteractionOption[] };
};

function slashEntityId(value: string | number | undefined): number | null {
  return parseEntityId(value);
}
type QueueLike = { add(name: string, data: unknown, options?: { jobId?: string }): Promise<{ id?: string }> };

const message = (content: string) => ({ type: 4, data: { content, flags: 64 } });
const option = (options: InteractionOption[] | undefined, name: string) =>
  options?.find((entry) => entry.name === name)?.value;

/** Paths with real handlers in DiscordBotService.handleInteraction. */
export const implementedBotCommandPaths = [
  'help', 'bot.ping', 'bot.about', 'verify', 'account.me', 'account.unlink',
  'tournament.list', 'tournament.get', 'tournament.create', 'tournament.update',
  'edition.list', 'edition.get', 'edition.set-status', 'edition.create', 'edition.open', 'edition.close',
  'team.list', 'team.get', 'team.create', 'team.invite',
  'player.list', 'player.get', 'player.register',
  'staff.list', 'staff.add', 'staff.remove',
  'round.list', 'round.get', 'round.create',
  'mappool.list', 'mappool.get', 'mappool.publish', 'mappool.generate-pack',
  'bracket.list', 'bracket.get', 'bracket.create',
  'bracket-node.get', 'bracket-node.advance',
  'lobby.list', 'lobby.show', 'lobby.create', 'lobby.schedule', 'lobby.lock-scores',
  'lobby.set-referee', 'lobby.claim-referee', 'lobby.leave-referee', 'lobby.set-osu-lobby',
  'lobby.import-scores',
  'match.list', 'match.show', 'match.forfeit',
  'schedule.list', 'schedule.propose-lobby', 'schedule.join-lobby', 'schedule.switch-lobby',
  'schedule.request', 'schedule.confirm',
  'roster.list',
] as const;

export function listMissingBotCommandHandlers(implemented: readonly string[] = implementedBotCommandPaths) {
  const have = new Set<string>(implemented);
  return listCatalogCommandPaths().filter((path) => !have.has(path));
}

export class DiscordBotService {
  constructor(
    private readonly db: Database,
    private readonly verifyUrl = '/verify',
    private readonly importQueue?: QueueLike,
    private readonly packQueue?: QueueLike,
  ) {}

  async handleInteraction(input: DiscordInteraction) {
    if (input.type === 1) return { type: 1 };
    if (input.type !== 2 || !input.data?.name) return message('Unsupported interaction.');

    const root = input.data.name;
    const first = input.data.options?.[0];
    const sub = first && botCommandCatalog.some((group) =>
      group.name === root && group.commands.some((entry) => entry.name === first.name))
      ? first
      : undefined;
    const path = sub ? `${root}.${sub.name}` : root;
    const options = sub?.options ?? input.data.options;

    switch (path) {
      case 'ping':
      case 'bot.ping':
        return message('Pong!');
      case 'bot.about':
        return message('osuTourney Discord bot — slash commands for tournament ops.');
      case 'help':
        return this.help();
      case 'me':
      case 'account.me':
        return this.me(input);
      case 'account.unlink':
        return this.unlink(input);
      case 'verify':
        return message(`Link your account: ${this.verifyUrl}`);
      case 'tournament.list':
        return this.tournamentList(input.guild_id);
      case 'tournament.get':
        return this.tournamentGet(input.guild_id);
      case 'tournament.create':
        return this.tournamentCreate(input, options);
      case 'tournament.update':
        return this.tournamentUpdate(input, options);
      case 'edition.list':
        return this.editionList(input.guild_id);
      case 'edition.get':
        return this.editionGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'edition.set-status':
        return this.setEditionStatus(input, options);
      case 'edition.create':
        return this.editionCreate(input, options);
      case 'edition.open':
        return this.editionLifecycle(input, 'open');
      case 'edition.close':
        return this.editionLifecycle(input, 'close');
      case 'team.list':
        return this.teamList(input.guild_id);
      case 'team.get':
        return this.teamGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'team.create':
        return this.teamCreate(input, options);
      case 'team.invite':
        return this.teamInvite(input, options);
      case 'player.list':
        return this.rosterList(input.guild_id);
      case 'player.get':
        return this.playerGet(input.guild_id, slashEntityId(option(options, 'id') ?? option(options, 'user_id')) ?? 0);
      case 'player.register':
        return this.register(input);
      case 'staff.list':
        return this.staffList(input.guild_id);
      case 'staff.add':
        return this.staffAdd(input, options);
      case 'staff.remove':
        return this.staffRemove(input, options);
      case 'round.list':
        return this.roundList(input.guild_id);
      case 'round.get':
        return this.roundGet(slashEntityId(option(options, 'id')) ?? 0);
      case 'round.create':
        return this.roundCreate(input, options);
      case 'mappool.list':
        return this.mappoolList(input.guild_id);
      case 'mappool.get':
        return this.mappoolGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'mappool.publish':
        return this.mappoolPublish(input, options);
      case 'mappool.generate-pack':
        return this.mappoolGeneratePack(input, options);
      case 'bracket.list':
        return this.bracketList(input.guild_id);
      case 'bracket.get':
        return this.bracketGet(slashEntityId(option(options, 'id')) ?? 0);
      case 'bracket.create':
        return this.bracketCreate(input, options);
      case 'bracket-node.get':
        return this.bracketNodeGet(slashEntityId(option(options, 'id')) ?? 0);
      case 'bracket-node.advance':
        return this.bracketNodeAdvance(input, options);
      case 'lobby.list':
        return this.lobbyList(input.guild_id);
      case 'lobby.show':
        return this.lobbyShow(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'lobby.create':
        return this.lobbyCreate(input, options);
      case 'lobby.schedule':
        return this.lobbySchedule(input, options);
      case 'lobby.lock-scores':
        return this.lobbyLockScores(input, options);
      case 'lobby.set-referee':
        return this.lobbySetReferee(input, options);
      case 'lobby.claim-referee':
        return this.lobbyClaimReferee(input, options);
      case 'lobby.leave-referee':
        return this.lobbyLeaveReferee(input, options);
      case 'lobby.set-osu-lobby':
        return this.lobbySetOsuLobby(input, options);
      case 'lobby.import-scores':
        return this.importScores(input, options);
      case 'match.list':
        return this.matchList(input.guild_id);
      case 'match.show':
        return this.matchShow(slashEntityId(option(options, 'id')) ?? 0);
      case 'match.forfeit':
        return this.matchForfeit(input, options);
      case 'schedule.list':
        return this.scheduleList(input.guild_id);
      case 'schedule.propose-lobby':
        return this.proposeLobby(input, options);
      case 'schedule.join-lobby':
        return this.scheduleJoinLobby(input, options);
      case 'schedule.switch-lobby':
        return this.scheduleSwitchLobby(input, options);
      case 'schedule.request':
        return this.scheduleRequest(input, options);
      case 'schedule.confirm':
        return this.scheduleConfirm(input, options);
      case 'roster.list':
        return this.rosterList(input.guild_id);
      default:
        return message(`Command \`${path}\` is not implemented.`);
    }
  }

  private help() {
    const groups = getBotCommandCatalog().groups;
    return message(groups.map((group) =>
      `**${group.name}**: ${group.commands.map((entry) => entry.name).join(', ')}`).join('\n'));
  }

  private async me(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return message('Discord user was not provided.');
    const [user] = await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1);
    if (!user) return message(`No linked account. Use ${this.verifyUrl}`);
    return message(`**${user.username}**${user.osuId ? ` · osu! ${user.osuId}` : ''}`);
  }

  private async unlink(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return message('Discord user was not provided.');
    const [user] = await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1);
    if (!user) return message('No linked account.');
    await this.db.update(users).set({ discordId: null, updatedAt: new Date() }).where(eq(users.id, user.id));
    await this.audit('user.unlink_discord', 'user', user.id, user.id, { discordId: null });
    return message('Discord account unlinked.');
  }

  private async activeEdition(guildId?: string) {
    if (!guildId) return undefined;
    const [row] = await this.db.select({ edition: editions })
      .from(tournaments)
      .innerJoin(editions, eq(editions.tournament_id, tournaments.id))
      .where(eq(tournaments.guild_id, guildId))
      .orderBy(desc(editions.index))
      .limit(1);
    return row?.edition;
  }

  private async linkedUser(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return undefined;
    return (await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1))[0];
  }

  private async tournamentList(guildId?: string) {
    const rows = guildId
      ? await this.db.select().from(tournaments).where(eq(tournaments.guild_id, guildId))
      : [];
    if (rows.length === 0) return message('No tournaments found for this server.');
    return message(rows.map((row) => `**${row.name}** (\`${row.id}\`)`).join('\n'));
  }

  private async tournamentGet(guildId?: string) {
    if (!guildId) return message('This command must be used in a server.');
    const [row] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, guildId)).limit(1);
    if (!row) return message('Tournament not found.');
    return message(`**${row.name}** · ${row.shortName}${row.active ? ' · active' : ''}`);
  }

  private async tournamentCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    if (!input.guild_id) return message('This command must be used in a server.');
    // First tournament can be created before an edition/staff exists.
    if (await this.activeEdition(input.guild_id)) {
      const denied = await this.requirePermission(input, 'tournament.manage');
      if (denied) return denied;
    }
    const name = String(option(options, 'name') ?? '');
    const shortName = String(option(options, 'short_name') ?? option(options, 'shortName') ?? name.slice(0, 16));
    if (!name) return message('name is required.');
    const [existing] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (existing) return message(`This server already has **${existing.name}**.`);
    const [row] = await this.db.insert(tournaments).values({
      guild_id: input.guild_id, name, shortName, active: true,
    }).returning();
    await this.audit('tournament.create', 'tournament', row?.id, user.id, row);
    return message(row ? `Created tournament **${row.name}** (\`${row.id}\`).` : 'Tournament created.');
  }

  private async tournamentUpdate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'tournament.manage');
    if (denied) return denied;
    if (!input.guild_id) return message('This command must be used in a server.');
    const [row] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (!row) return message('Tournament not found.');
    const name = option(options, 'name');
    const shortName = option(options, 'short_name') ?? option(options, 'shortName');
    const [updated] = await this.db.update(tournaments).set({
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof shortName === 'string' ? { shortName } : {}),
      updatedAt: new Date(),
    }).where(eq(tournaments.id, row.id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('tournament.update', 'tournament', row.id, user?.id, updated);
    return message(`Updated **${updated?.name ?? row.name}**.`);
  }

  private async register(input: DiscordInteraction) {
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const [existing] = await this.db.select().from(players)
      .where(and(eq(players.edition_id, edition.id), eq(players.user_id, user.id))).limit(1);
    if (existing) return message(`You are already registered for **${edition.name}**.`);
    const [registered] = await this.db.insert(players).values({ edition_id: edition.id, user_id: user.id }).returning();
    await this.audit('player.register', 'player', registered?.id, user.id, registered, { edition_id: edition.id });
    await this.syncPlayerDiscordRole(input.guild_id, edition, user);
    return message(`Registered **${user.username}** for **${edition.name}**.`);
  }

  private async teamList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select().from(teams).where(eq(teams.edition_id, edition.id)).orderBy(asc(teams.seed));
    if (rows.length === 0) return message('No teams found.');
    return message(rows.map((team) => `${team.seed ? `#${team.seed} ` : ''}**${team.name}**`).join('\n'));
  }

  private async teamGet(guildId: string | undefined, id: number) {
    if (!id) return message('Team id is required.');
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const [team] = await this.db.select().from(teams)
      .where(and(eq(teams.id, id), eq(teams.edition_id, edition.id))).limit(1);
    if (!team) return message('Team not found.');
    return message(`**${team.name}** · seed ${team.seed ?? '—'} · \`${team.id}\``);
  }

  private async teamCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const name = String(option(options, 'name') ?? '');
    if (!name) return message('name is required.');
    const [team] = await this.db.insert(teams).values({
      edition_id: edition.id, name, captain_id: user.id,
    }).returning();
    await this.audit('team.create', 'team', team?.id, user.id, team, { edition_id: edition.id });
    if (team && input.guild_id) await this.syncTeamDiscordRole(input.guild_id, team, user);
    return message(team ? `Created team **${team.name}** (\`${team.id}\`).` : 'Team created.');
  }

  private async teamInvite(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    const teamId = slashEntityId(option(options, 'team_id'));
    const inviteeId = slashEntityId(option(options, 'user_id'));
    if (teamId == null || inviteeId == null) return message('team_id and user_id are required.');
    const [invite] = await this.db.insert(teamInvites).values({
      team_id: teamId, user_id: inviteeId, invited_by: user.id, status: 'pending',
    }).onConflictDoNothing().returning();
    await this.audit('team_invite.create', 'team_invite', invite?.id, user.id, invite);
    return message(invite ? `Invite created (\`${invite.id}\`).` : 'Invite already exists or could not be created.');
  }

  private async playerGet(guildId: string | undefined, id: number) {
    if (!id) return message('Player id or user_id is required.');
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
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
      if (!byUser) return message('Player not found.');
      return message(`**${byUser.user.username}** · ${byUser.team?.name ?? 'Free agent'} · ${byUser.player.status}`);
    }
    return message(`**${row.user.username}** · ${row.team?.name ?? 'Free agent'} · ${row.player.status}`);
  }

  private async staffList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select({ staff: staffMembers, user: users }).from(staffMembers)
      .innerJoin(users, eq(staffMembers.user_id, users.id))
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.active, true)));
    if (rows.length === 0) return message('No staff members found.');
    return message(rows.map(({ staff, user }) => {
      const roles = Array.isArray(staff.roles) ? staff.roles.join(', ') : 'staff';
      return `**${user.username}** · ${roles}`;
    }).join('\n'));
  }

  private async staffAdd(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'staff.manage');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const userId = slashEntityId(option(options, 'user_id'));
    const role = String(option(options, 'role') ?? 'staff');
    if (userId == null) return message('user_id is required.');
    const [row] = await this.db.insert(staffMembers).values({
      edition_id: edition.id, user_id: userId, roles: [role], active: true, permissions: [],
    }).onConflictDoUpdate({
      target: [staffMembers.edition_id, staffMembers.user_id],
      set: { roles: [role], active: true, updatedAt: new Date() },
    }).returning();
    const actor = await this.linkedUser(input);
    await this.audit('staff.add', 'staff_member', row?.id, actor?.id, row, { edition_id: edition.id });
    return message(row ? `Added staff \`${row.user_id}\` as **${role}**.` : 'Staff added.');
  }

  private async staffRemove(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'staff.manage');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const userId = slashEntityId(option(options, 'user_id'));
    if (userId == null) return message('user_id is required.');
    const [row] = await this.db.update(staffMembers).set({ active: false, updatedAt: new Date() })
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.user_id, userId))).returning();
    const actor = await this.linkedUser(input);
    await this.audit('staff.remove', 'staff_member', row?.id, actor?.id, row, { edition_id: edition.id });
    return message(row ? `Deactivated staff \`${userId}\`.` : 'Staff member not found.');
  }

  private async mappoolList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select().from(mappools).where(eq(mappools.edition_id, edition.id));
    if (rows.length === 0) return message('No mappools found.');
    return message(rows.map((pool) => `**${pool.name}** · ${pool.status} · \`${pool.id}\``).join('\n'));
  }

  private async mappoolGet(guildId: string | undefined, id: number) {
    if (!id) return message('Mappool id is required.');
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const [pool] = await this.db.select().from(mappools)
      .where(and(eq(mappools.id, id), eq(mappools.edition_id, edition.id))).limit(1);
    if (!pool) return message('Mappool not found.');
    return message(`**${pool.name}** · ${pool.status}${pool.published ? ' · published' : ''}`);
  }

  private async mappoolPublish(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'mappool.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return message('id is required.');
    const [pool] = await this.db.update(mappools).set({
      status: 'published', published: true, updatedAt: new Date(),
    }).where(eq(mappools.id, id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('mappool.publish', 'mappool', pool?.id, user?.id, pool);
    return message(pool ? `Published **${pool.name}**.` : 'Mappool not found.');
  }

  private async mappoolGeneratePack(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'mappool.manage');
    if (denied) return denied;
    if (!this.packQueue) return message('Pack generation queue is unavailable.');
    const donorDenied = await this.requireDonor(input.guild_id);
    if (donorDenied) return donorDenied;
    const mappoolId = slashEntityId(option(options, 'id'));
    if (!mappoolId) return message('id is required.');
    const event_id = crypto.randomUUID();
    const [run] = await this.db.insert(jobRuns).values({
      jobName: 'mappool.generate-pack', status: 'queued', input: { event_id, mappool_id: mappoolId },
    }).returning();
    if (!run) return message('Could not create job run.');
    await this.packQueue.add('generate-pack', {
      event_id, mappool_id: mappoolId, job_run_id: run.id,
    }, { jobId: event_id });
    await this.audit('mappool.generate_pack.enqueue', 'mappool', mappoolId, undefined, { event_id });
    return message(`Pack generation queued for mappool \`${mappoolId}\`.`);
  }

  private async requireDonor(guildId?: string) {
    if (!guildId) return message('This command must be used in a Discord server.');
    const [row] = await this.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.guild_id, guildId))
      .limit(1);
    if (!guildHasActiveDonation(row)) {
      return message('Generate pack requires an active donation for this server. See Donaciones on the website.');
    }
    return null;
  }

  private async roundList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select({
      round: rounds,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)))
      .orderBy(asc(rounds.index));
    if (rows.length === 0) return message('No rounds found.');
    return message(rows.map(({ round, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? 'edition';
      return `**${scope} / ${round.name}** · \`${round.id}\``;
    }).join('\n'));
  }

  private async roundGet(id: number) {
    if (!id) return message('Round id is required.');
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, id)).limit(1);
    if (!round) return message('Round not found.');
    return message(`**${round.name}** · index ${round.index} · \`${round.id}\``);
  }

  private async roundCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const phaseId = slashEntityId(option(options, 'phase_id'));
    const name = String(option(options, 'name') ?? '');
    const index = Number(option(options, 'index') ?? 0);
    if (!phaseId || !name) return message('phase_id and name are required.');
    const [round] = await this.db.insert(rounds).values({ phase_id: phaseId, name, index }).returning();
    const user = await this.linkedUser(input);
    await this.audit('round.create', 'round', round?.id, user?.id, round);
    return message(round ? `Created round **${round.name}** (\`${round.id}\`).` : 'Round created.');
  }

  private async bracketList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select({
      bracket: brackets,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(brackets)
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)));
    if (rows.length === 0) return message('No brackets found.');
    return message(rows.map(({ bracket, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? 'edition';
      return `**${bracket.name}** · ${bracket.type} · ${scope} · \`${bracket.id}\``;
    }).join('\n'));
  }

  private async bracketGet(id: number) {
    if (!id) return message('Bracket id is required.');
    const [bracket] = await this.db.select().from(brackets).where(eq(brackets.id, id)).limit(1);
    if (!bracket) return message('Bracket not found.');
    return message(`**${bracket.name}** · ${bracket.type} · \`${bracket.id}\``);
  }

  private async bracketCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const phaseId = slashEntityId(option(options, 'phase_id'));
    const name = String(option(options, 'name') ?? '');
    const type = String(option(options, 'type') ?? 'single_elim');
    if (!phaseId || !name) return message('phase_id and name are required.');
    const [bracket] = await this.db.insert(brackets).values({ phase_id: phaseId, name, type }).returning();
    const user = await this.linkedUser(input);
    await this.audit('bracket.create', 'bracket', bracket?.id, user?.id, bracket);
    return message(bracket ? `Created bracket **${bracket.name}** (\`${bracket.id}\`).` : 'Bracket created.');
  }

  private async bracketNodeGet(id: number) {
    if (!id) return message('Bracket node id is required.');
    const [node] = await this.db.select().from(bracketNodes).where(eq(bracketNodes.id, id)).limit(1);
    if (!node) return message('Bracket node not found.');
    const state = node.state as Record<string, unknown>;
    return message(
      `Node \`${node.id}\` · index ${node.index}`
      + `${state.home_team_id ? ` · home ${state.home_team_id}` : ''}`
      + `${state.away_team_id ? ` · away ${state.away_team_id}` : ''}`
      + `${state.winner_team_id ? ` · winner ${state.winner_team_id}` : ''}`,
    );
  }

  private async bracketNodeAdvance(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return message('id and winner_team_id are required.');
    const [node] = await this.db.select().from(bracketNodes).where(eq(bracketNodes.id, id)).limit(1);
    if (!node) return message('Bracket node not found.');
    const state = { ...(node.state as Record<string, unknown>), winner_team_id: winner };
    await this.db.update(bracketNodes).set({ state, updatedAt: new Date() }).where(eq(bracketNodes.id, id));
    if (node.next_node_id) {
      const [target] = await this.db.select().from(bracketNodes).where(eq(bracketNodes.id, node.next_node_id)).limit(1);
      if (target) {
        const next = { ...(target.state as Record<string, unknown>) };
        if (!next.home_team_id) next.home_team_id = winner;
        else if (!next.away_team_id) next.away_team_id = winner;
        await this.db.update(bracketNodes).set({ state: next, updatedAt: new Date() })
          .where(eq(bracketNodes.id, target.id));
      }
    }
    const user = await this.linkedUser(input);
    await this.audit('bracket-node.advance', 'bracket-node', id, user?.id, { winner_team_id: winner });
    return message(`Advanced node \`${id}\` with winner \`${winner}\`.`);
  }

  private async editionList(guildId?: string) {
    if (!guildId) return message('This command must be used in a server.');
    const rows = await this.db.select({ edition: editions })
      .from(tournaments)
      .innerJoin(editions, eq(editions.tournament_id, tournaments.id))
      .where(eq(tournaments.guild_id, guildId))
      .orderBy(desc(editions.index));
    if (rows.length === 0) return message('No editions found.');
    return message(rows.map(({ edition }) => `#${edition.index} **${edition.name}** (${edition.status})`).join('\n'));
  }

  private async editionGet(guildId: string | undefined, id: number) {
    const edition = id
      ? (await this.db.select().from(editions).where(eq(editions.id, id)).limit(1))[0]
      : await this.activeEdition(guildId);
    if (!edition) return message('Edition not found.');
    return message(`**${edition.name}** · ${edition.status} · ${edition.gamemode}`);
  }

  private async editionCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'edition.manage');
    if (denied) return denied;
    if (!input.guild_id) return message('This command must be used in a server.');
    const [tournament] = await this.db.select().from(tournaments)
      .where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (!tournament) return message('Create a tournament first.');
    const name = String(option(options, 'name') ?? '');
    if (!name) return message('name is required.');
    const existing = await this.db.select({ index: editions.index }).from(editions)
      .where(eq(editions.tournament_id, tournament.id)).orderBy(desc(editions.index)).limit(1);
    const index = (existing[0]?.index ?? 0) + 1;
    const [edition] = await this.db.insert(editions).values({
      tournament_id: tournament.id, name, index, status: 'draft', gamemode: 'osu',
    }).returning();
    const user = await this.linkedUser(input);
    await this.audit('edition.create', 'edition', edition?.id, user?.id, edition);
    return message(edition ? `Created edition **${edition.name}** (\`${edition.id}\`).` : 'Edition created.');
  }

  private async lobbyList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select().from(lobbies)
      .where(eq(lobbies.edition_id, edition.id))
      .orderBy(desc(lobbies.scheduledAt));
    if (rows.length === 0) return message('No lobbies found.');
    return message(rows.map((lobby) => `**${lobby.name}** · ${lobby.status} · \`${lobby.id}\``).join('\n'));
  }

  private async lobbyShow(guildId: string | undefined, id: number) {
    if (!id) return message('Lobby id is required.');
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const [lobby] = await this.db.select().from(lobbies)
      .where(and(eq(lobbies.id, id), eq(lobbies.edition_id, edition.id))).limit(1);
    if (!lobby) return message('Lobby not found.');
    return message(`**${lobby.name}** · ${lobby.status}${lobby.externalId ? ` · osu! ${lobby.externalId}` : ''}`);
  }

  private async lobbyCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const name = String(option(options, 'name') ?? 'Lobby');
    const roundId = option(options, 'round_id');
    const [lobby] = await this.db.insert(lobbies).values({
      edition_id: edition.id,
      name,
      round_id: typeof roundId === 'number' ? roundId : slashEntityId(roundId),
      status: 'scheduled',
    }).returning();
    const user = await this.linkedUser(input);
    await this.audit('lobby.create', 'lobby', lobby?.id, user?.id, lobby, { edition_id: edition.id });
    return message(lobby ? `Created lobby **${lobby.name}** (\`${lobby.id}\`).` : 'Lobby created.');
  }

  private async lobbySchedule(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (id == null || !scheduleAt || Number.isNaN(new Date(scheduleAt).getTime())) {
      return message('id and a valid schedule_at are required.');
    }
    const [lobby] = await this.db.update(lobbies).set({
      scheduledAt: new Date(scheduleAt), status: 'scheduled', updatedAt: new Date(),
    }).where(eq(lobbies.id, id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('lobby.schedule', 'lobby', lobby?.id, user?.id, lobby);
    return message(lobby ? `Scheduled **${lobby.name}** for ${scheduleAt}.` : 'Lobby not found.');
  }

  private async lobbyLockScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const lockedRaw = option(options, 'locked');
    if (id == null || typeof lockedRaw !== 'boolean') return message('id and locked (boolean) are required.');
    const [lobby] = await this.db.select().from(lobbies).where(eq(lobbies.id, id)).limit(1);
    if (!lobby) return message('Lobby not found.');
    const settings = {
      ...(lobby.settings && typeof lobby.settings === 'object' ? lobby.settings as Record<string, unknown> : {}),
      scoresLocked: lockedRaw,
    };
    await this.db.update(lobbies).set({ settings, updatedAt: new Date() }).where(eq(lobbies.id, id));
    const user = await this.linkedUser(input);
    await this.audit('lobby.lock-scores', 'lobby', id, user?.id, { scoresLocked: lockedRaw });
    return message(`Lobby \`${id}\` scores ${lockedRaw ? 'locked' : 'unlocked'}.`);
  }

  private async lobbySetReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const userId = slashEntityId(option(options, 'user_id'));
    if (id == null || userId == null) return message('id and user_id are required.');
    return this.patchLobbyStaff(input, id, 'referee', userId, 'assign');
  }

  private async lobbyClaimReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return message('id is required.');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'join');
  }

  private async lobbyLeaveReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const user = await this.linkedUser(input);
    if (!user) return message(`Link your account first: ${this.verifyUrl}`);
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return message('id is required.');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'leave');
  }

  private async lobbySetOsuLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const osuLobbyId = String(option(options, 'osu_lobby_id') ?? '');
    if (id == null || !osuLobbyId) return message('id and osu_lobby_id are required.');
    const [lobby] = await this.db.select().from(lobbies).where(eq(lobbies.id, id)).limit(1);
    if (!lobby) return message('Lobby not found.');
    const settings = {
      ...(lobby.settings && typeof lobby.settings === 'object' ? lobby.settings as Record<string, unknown> : {}),
      osuLobbyId,
      osuLobbyUrl: `https://osu.ppy.sh/matches/${osuLobbyId}`,
    };
    const [updated] = await this.db.update(lobbies).set({
      externalId: osuLobbyId, settings, updatedAt: new Date(),
    }).where(eq(lobbies.id, id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('lobby.set-osu-lobby', 'lobby', id, user?.id, updated);
    return message(`Lobby \`${id}\` linked to osu! mp **${osuLobbyId}**.`);
  }

  private async patchLobbyStaff(
    input: DiscordInteraction,
    lobbyId: number,
    role: 'referee' | 'streamer' | 'caster',
    userId: number,
    mode: 'assign' | 'join' | 'leave',
  ) {
    const [lobby] = await this.db.select().from(lobbies).where(eq(lobbies.id, lobbyId)).limit(1);
    if (!lobby) return message('Lobby not found.');
    const settings = {
      ...(lobby.settings && typeof lobby.settings === 'object' ? lobby.settings as Record<string, unknown> : {}),
    };
    const idsKey = `${role}_ids`;
    const idKey = `${role}_id`;
    const current = Array.isArray(settings[idsKey])
      ? (settings[idsKey] as unknown[]).filter((id): id is number => typeof id === 'number')
      : typeof settings[idKey] === 'number' ? [settings[idKey] as number] : [];
    let next: number[];
    if (mode === 'assign') next = [userId];
    else if (mode === 'join') next = current.includes(userId) ? current : [...current, userId];
    else next = current.filter((id) => id !== userId);
    settings[idKey] = next[0] ?? null;
    settings[idsKey] = next;
    await this.db.update(lobbies).set({ settings, updatedAt: new Date() }).where(eq(lobbies.id, lobbyId));
    const actor = await this.linkedUser(input);
    await this.audit(`lobby.${mode}-${role}`, 'lobby', lobbyId, actor?.id, { [idKey]: next[0] ?? null, [idsKey]: next });
    return message(`Lobby \`${lobbyId}\` ${role} updated.`);
  }

  private async importScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    if (!this.importQueue) return message('Score import queue is unavailable.');
    const lobbyId = String(option(options, 'lobby_id') ?? option(options, 'id') ?? '');
    const osuMatchId = option(options, 'osu_match_id') ?? option(options, 'osu-match-id');
    const raw = option(options, 'payload');
    if (lobbyId == null) return message('lobby_id is required.');
    let payload: unknown;
    if (typeof raw === 'string') {
      try {
        payload = JSON.parse(raw);
      } catch {
        return message('payload must be valid JSON.');
      }
    } else if (typeof osuMatchId === 'string' && osuMatchId) {
      payload = { osuMatchId };
    } else {
      return message('payload or osu_match_id is required.');
    }
    const event_id = crypto.randomUUID();
    const [run] = await this.db.insert(jobRuns).values({
      jobName: 'competition.import-osu-scores', status: 'queued', input: { event_id, lobby_id: lobbyId, payload },
    }).returning();
    const job = await this.importQueue.add('import', { event_id, lobby_id: lobbyId, payload }, { jobId: event_id });
    if (run) await this.db.update(jobRuns).set({ jobId: String(job.id ?? event_id) }).where(eq(jobRuns.id, run.id));
    await this.audit('lobby.import_scores.enqueue', 'lobby', lobbyId, undefined, { event_id, job_run_id: run?.id });
    return message(`Score import queued for lobby \`${lobbyId}\`.`);
  }

  private async matchList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return message('No matches found.');
    return message(rows.map((match) =>
      `\`${match.id}\` · ${match.status}${match.scheduledAt ? ` · ${match.scheduledAt.toISOString()}` : ''}`).join('\n'));
  }

  private async matchShow(id: number) {
    if (!id) return message('Match id is required.');
    const [match] = await this.db.select().from(matches).where(eq(matches.id, id)).limit(1);
    if (!match) return message('Match not found.');
    return message(
      `Match \`${match.id}\` · ${match.status}`
      + `${match.home_team_id ? ` · home ${match.home_team_id}` : ''}`
      + `${match.away_team_id ? ` · away ${match.away_team_id}` : ''}`
      + `${match.winner_team_id ? ` · winner ${match.winner_team_id}` : ''}`,
    );
  }

  private async matchForfeit(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return message('id and winner_team_id are required.');
    const [match] = await this.db.update(matches).set({
      status: 'completed',
      winner_team_id: winner,
      endedAt: new Date(),
      result: { forfeit: true },
      updatedAt: new Date(),
    }).where(eq(matches.id, id)).returning();
    if (match?.lobby_id) {
      await this.db.update(lobbies).set({ status: 'forfeit', endedAt: new Date(), updatedAt: new Date() })
        .where(eq(lobbies.id, match.lobby_id));
    }
    const user = await this.linkedUser(input);
    await this.audit('match.forfeit', 'match', match?.id, user?.id, match);
    return message(match ? `Forfeit recorded for match \`${match.id}\`.` : 'Match not found.');
  }

  private async scheduleList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return message('No scheduled matches found.');
    return message(rows.map((match) =>
      `\`${match.id}\` · ${match.status}${match.scheduledAt ? ` · ${match.scheduledAt.toISOString()}` : ''}`).join('\n'));
  }

  private dbPair() {
    return { dbRead: this.db, dbWrite: this.db };
  }

  private async scheduleJoinLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) {
      return message(!user ? `Link your account first: ${this.verifyUrl}` : 'No active edition is configured.');
    }
    const lobbyId = slashEntityId(option(options, 'lobby_id'));
    if (lobbyId == null) return message('lobby_id is required.');
    const teamOpt = slashEntityId(option(options, 'team_id'));
    try {
      const team_id = await resolveEditionTeamForUser(
        this.db,
        edition.id,
        user.id,
        teamOpt,
      );
      const lobby = await joinQualifierLobbyMembership(this.dbPair(), {
        edition_id: edition.id,
        lobby_id: lobbyId,
        team_id,
      });
      await this.audit('qualifier_lobby.join', 'lobby', lobby.id, user.id, lobby, { edition_id: edition.id });
      return message(`Joined qualifier lobby **${lobby.name ?? lobby.id}** (\`${lobby.id}\`).`);
    } catch (error) {
      return message(error instanceof Error ? error.message : 'Join failed.');
    }
  }

  private async scheduleSwitchLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) {
      return message(!user ? `Link your account first: ${this.verifyUrl}` : 'No active edition is configured.');
    }
    const lobbyId = slashEntityId(option(options, 'lobby_id'));
    if (lobbyId == null) return message('lobby_id is required.');
    const fromLobbyId = slashEntityId(option(options, 'from_lobby_id'));
    const teamOpt = slashEntityId(option(options, 'team_id'));
    try {
      const team_id = await resolveEditionTeamForUser(
        this.db,
        edition.id,
        user.id,
        teamOpt,
      );
      const lobby = await switchQualifierLobbyMembership(this.dbPair(), {
        edition_id: edition.id,
        lobby_id: lobbyId,
        team_id,
        from_lobby_id: fromLobbyId,
      });
      await this.audit('qualifier_lobby.switch', 'lobby', lobby.id, user.id, lobby, {
        edition_id: edition.id,
        from_lobby_id: fromLobbyId,
      });
      return message(`Now in qualifier lobby **${lobby.name ?? lobby.id}** (\`${lobby.id}\`).`);
    } catch (error) {
      return message(error instanceof Error ? error.message : 'Switch failed.');
    }
  }

  private async proposeLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return message(!user ? `Link your account first: ${this.verifyUrl}` : 'No active edition is configured.');
    const roundId = slashEntityId(option(options, 'round_id'));
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (roundId == null || !scheduleAt || Number.isNaN(new Date(scheduleAt).getTime())) {
      return message('round_id and a valid schedule_at are required.');
    }
    const teamId = slashEntityId(option(options, 'team_id'));
    const [request] = await this.db.insert(scheduleRequests).values({
      edition_id: edition.id,
      team_id: teamId,
      requested_by: user.id,
      type: 'qualifier_propose_lobby',
      requestedAt: new Date(),
      payload: { round_id: roundId, schedule_at: scheduleAt, name: option(options, 'name') ?? 'Qualifier lobby' },
    }).returning();
    await this.audit('schedule_request.create', 'schedule_request', request?.id, user.id, request, { edition_id: edition.id });
    return message(`Lobby proposal created${request ? `: \`${request.id}\`` : '.'}`);
  }

  private async scheduleRequest(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return message(!user ? `Link your account first: ${this.verifyUrl}` : 'No active edition is configured.');
    const type = String(option(options, 'type') ?? 'reschedule');
    const matchId = option(options, 'match_id');
    const scheduleAt = option(options, 'schedule_at');
    const [request] = await this.db.insert(scheduleRequests).values({
      edition_id: edition.id,
      requested_by: user.id,
      type,
      requestedAt: new Date(),
      payload: {
        match_id: matchId,
        schedule_at: scheduleAt,
      },
    }).returning();
    await this.audit('schedule_request.create', 'schedule_request', request?.id, user.id, request, { edition_id: edition.id });
    return message(`Schedule request created${request ? `: \`${request.id}\`` : '.'}`);
  }

  private async scheduleConfirm(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'competition.manage');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return message('id is required.');
    const [request] = await this.db.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!request) return message('Schedule request not found.');
    const payload = (request.payload ?? {}) as Record<string, unknown>;
    const matchId = typeof payload.match_id === 'number' ? payload.match_id : undefined;
    const scheduleAt = typeof payload.schedule_at === 'string' ? new Date(payload.schedule_at) : undefined;
    if (matchId && scheduleAt && !Number.isNaN(scheduleAt.getTime())) {
      await this.db.update(matches).set({
        scheduledAt: scheduleAt, status: 'scheduled', updatedAt: new Date(),
      }).where(eq(matches.id, matchId));
    }
    const [updated] = await this.db.update(scheduleRequests).set({
      status: 'approved', updatedAt: new Date(),
    }).where(eq(scheduleRequests.id, id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('schedule_request.confirm', 'schedule_request', id, user?.id, updated);
    return message(`Schedule request \`${id}\` confirmed.`);
  }

  private async rosterList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return message('No active edition is configured for this server.');
    const rows = await this.db.select({ player: players, user: users, team: teams }).from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .leftJoin(teams, eq(players.team_id, teams.id))
      .where(eq(players.edition_id, edition.id));
    if (rows.length === 0) return message('No registered players found.');
    return message(rows.map(({ player, user, team }) =>
      `**${user.username}** · ${team?.name ?? 'Free agent'} · ${player.status}`).join('\n'));
  }

  private async editionLifecycle(input: DiscordInteraction, action: 'open' | 'close') {
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return message('No active edition is configured for this server.');
    const status = action === 'open'
      ? (edition.status === 'draft' ? 'registration' : edition.status === 'registration' ? 'active' : null)
      : (edition.status === 'active' ? 'completed' : edition.status === 'registration' ? 'archived' : null);
    if (!status) return message(`Cannot ${action} edition from status **${edition.status}**.`);
    return this.setEditionStatus(input, [{ name: 'status', value: status }]);
  }

  private async setEditionStatus(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'edition.manage');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    const status = String(option(options, 'status') ?? '');
    if (!edition || !['draft', 'registration', 'active', 'completed', 'archived'].includes(status)) {
      return message('A valid status is required.');
    }
    if (!validStatusTransition(edition.status, status)) return message(`Invalid status transition: ${edition.status} → ${status}.`);
    // Same brand snapshot as edition `updateEdition`: freeze tournament branding on -> completed.
    let snapshot: Partial<typeof editions.$inferInsert> = {};
    if (status === 'completed' && edition.status !== 'completed') {
      const [tournament] = await this.db.select().from(tournaments)
        .where(eq(tournaments.id, edition.tournament_id)).limit(1);
      if (tournament) {
        const brand = buildEditionBrandingSnapshot(tournament);
        const current = edition.settings && typeof edition.settings === 'object' && !Array.isArray(edition.settings)
          ? edition.settings as Record<string, unknown>
          : {};
        snapshot = {
          colors: brand.colors,
          settings: withBrandingSnapshot(current, brand),
        };
      }
    }
    await this.db.update(editions).set({ status, ...snapshot, updatedAt: new Date() }).where(eq(editions.id, edition.id));
    const user = await this.linkedUser(input);
    await this.audit('edition.update_status', 'edition', edition.id, user?.id, { status }, { edition_id: edition.id });
    return message(`**${edition.name}** status set to **${status}**.`);
  }

  private async requirePermission(input: DiscordInteraction, permission: string) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return message('An active edition and linked account are required.');
    const [staff] = await this.db.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.user_id, user.id), eq(staffMembers.active, true))).limit(1);
    const permissions = Array.isArray(staff?.permissions) ? staff.permissions as string[] : [];
    if (!staff || (!permissions.includes(permission) && !permissions.includes('*')
      && !permissions.includes('edition.manage') && !permissions.includes('competition.manage'))) {
      return message('You do not have permission to use this command.');
    }
    return undefined;
  }

  private audit(
    action: string,
    entityType: string,
    entityId: number | string | undefined,
    actor_id: number | undefined,
    after: unknown,
    metadata: Record<string, unknown> = {},
  ) {
    return this.db.insert(auditLogs).values({
      action,
      entityType,
      entityId: entityId == null ? null : String(entityId),
      actor_id: actor_id ?? null,
      after,
      metadata,
    });
  }

  private guildApi() {
    const token = process.env.DISCORD_BOT_TOKEN ?? '';
    return token ? new DiscordGuildService(token) : null;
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
    await this.db.update(teams).set({
      settings: withTeamDiscordRoleId(team.settings, roleId),
      updatedAt: new Date(),
    }).where(eq(teams.id, team.id));
    if (user.discordId) await assignDiscordRoles(guild, guildId, user.discordId, [roleId]);
  }
}

export function validStatusTransition(from: string, to: string) {
  return canTransitionEditionStatus(from as EditionStatus, to as EditionStatus);
}

export type AccessibleGuildDto = {
  id: string;
  name: string;
  icon_url: string | null;
  owner: boolean;
  is_admin: boolean;
  is_staff: boolean;
  staff_pending: boolean;
  bot_in_guild: boolean;
  pro: boolean;
  plan_code: string;
};

export type DiscordUserGuild = {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
};

/** Requests wait on these calls: better an error than a page that hangs. */
const DISCORD_TIMEOUT_MS = 5_000;

const discordStatus = (error: unknown): number | null => {
  const match = /^discord_api_error:(\d+)$/.exec(error instanceof Error ? error.message : '');
  return match ? Number(match[1]) : null;
};

export class DiscordGuildService {
  /**
   * Guilds of a user, by a digest of their OAuth token. Every guarded dashboard request of a
   * guild admin asks for them and Discord allows about one call per second: without this each
   * request waits for Discord. An admin removed in Discord keeps access for one minute, or for
   * one more request when idle, five minutes at most.
   */
  private readonly guildsByToken = new StaleCache<DiscordUserGuild[]>({
    freshMs: 60_000,
    maxAgeMs: 5 * 60_000,
    invalidates: (error) => [401, 403].includes(discordStatus(error) ?? 0),
  });
  private readonly botGuilds = new StaleCache<boolean>({ freshMs: 60_000, maxAgeMs: 10 * 60_000 });

  constructor(private readonly token: string) {}

  async roles(guildId: string, q = '') {
    const rows = await this.get<Array<{ id: string; name: string }>>(`/guilds/${guildId}/roles`);
    return this.search(rows, q);
  }

  async channels(guildId: string, q = '') {
    const rows = await this.get<Array<{ id: string; name?: string; type?: number }>>(`/guilds/${guildId}/channels`);
    // Go parity: text (0) + announcement (5)
    const filtered = rows.filter((row): row is { id: string; name: string; type?: number } =>
      Boolean(row.name) && (row.type === undefined || row.type === 0 || row.type === 5));
    return this.search(filtered, q);
  }

  async categories(guildId: string, q = '') {
    const rows = await this.get<Array<{ id: string; name?: string; type?: number }>>(`/guilds/${guildId}/channels`);
    const filtered = rows.filter((row): row is { id: string; name: string; type?: number } =>
      Boolean(row.name) && row.type === 4);
    return this.search(filtered, q);
  }

  async guild(guildId: string) {
    return this.get<Record<string, unknown>>(`/guilds/${guildId}?with_counts=true`);
  }

  async botInGuild(guildId: string): Promise<boolean> {
    try {
      return await this.botGuilds.get(guildId, async () => {
        try {
          await this.guild(guildId);
          return true;
        } catch (error) {
          if ([403, 404].includes(discordStatus(error) ?? 0)) return false;
          throw error;
        }
      });
    } catch {
      return false;
    }
  }

  async searchMembers(guildId: string, query: string) {
    const q = query.trim();
    if (!q) return { total: 0, items: [] as Array<Record<string, unknown>> };
    const rows = await this.get<Array<Record<string, unknown>>>(
      `/guilds/${guildId}/members/search?query=${encodeURIComponent(q)}&limit=25`,
    );
    const items = rows.map((row) => {
      const user = (row.user ?? {}) as Record<string, unknown>;
      const nick = typeof row.nick === 'string' ? row.nick : undefined;
      const username = typeof user.username === 'string' ? user.username : '';
      return {
        id: String(user.id ?? ''),
        username,
        discriminator: typeof user.discriminator === 'string' ? user.discriminator : '0',
        display_name: nick || username,
        avatar: typeof user.avatar === 'string' ? user.avatar : '',
        roles: Array.isArray(row.roles) ? row.roles : [],
        permissions: [],
      };
    });
    return { total: items.length, items };
  }

  /** Create a guild role; returns Discord role id or null on skip/failure. */
  async createRole(guildId: string, body: { name: string; color?: number; mentionable?: boolean }) {
    try {
      const created = await this.request<{ id?: string }>('POST', `/guilds/${guildId}/roles`, body);
      return typeof created.id === 'string' ? created.id : null;
    } catch {
      return null;
    }
  }

  async renameRole(guildId: string, roleId: string, name: string) {
    try {
      await this.request('PATCH', `/guilds/${guildId}/roles/${roleId}`, { name });
      return true;
    } catch {
      return false;
    }
  }

  async deleteRole(guildId: string, roleId: string) {
    try {
      await this.request('DELETE', `/guilds/${guildId}/roles/${roleId}`);
      return true;
    } catch {
      return false;
    }
  }

  async addMemberRole(guildId: string, discordUserId: string, roleId: string) {
    try {
      await this.request('PUT', `/guilds/${guildId}/members/${discordUserId}/roles/${roleId}`);
      return true;
    } catch {
      return false;
    }
  }

  async removeMemberRole(guildId: string, discordUserId: string, roleId: string) {
    try {
      await this.request('DELETE', `/guilds/${guildId}/members/${discordUserId}/roles/${roleId}`);
      return true;
    } catch {
      return false;
    }
  }

  /** Guilds of the owner of a user OAuth token (cached, see `guildsByToken`). */
  async userGuilds(userAccessToken: string): Promise<DiscordUserGuild[]> {
    const key = createHash('sha256').update(userAccessToken).digest('hex');
    return this.guildsByToken.get(key, async () => {
      const response = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`discord_api_error:${response.status}`);
      return response.json() as Promise<DiscordUserGuild[]>;
    });
  }

  private search<T extends { name: string }>(rows: T[], q: string) {
    const normalized = q.trim().toLowerCase();
    return normalized ? rows.filter((row) => row.name.toLowerCase().includes(normalized)) : rows;
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  private async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!this.token) throw new Error('discord_bot_token_not_configured');
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: {
        Authorization: `Bot ${this.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`discord_api_error:${response.status}`);
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }
}

export function isDiscordAdminPermissions(permissions: string | number | bigint): boolean {
  try {
    const bits = BigInt(permissions);
    const ADMINISTRATOR = 1n << 3n;
    const MANAGE_GUILD = 1n << 5n;
    return (bits & ADMINISTRATOR) !== 0n || (bits & MANAGE_GUILD) !== 0n;
  } catch {
    return false;
  }
}

export function discordIconUrl(guildId: string, icon: string | null | undefined): string | null {
  if (!icon) return null;
  const ext = icon.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${ext}`;
}
