export * from './bot-commands.catalog.js';
export * from './edition-role-sync.js';
export { verifyDiscordInteractionRequest } from './verify-interaction.js';
export { startDiscordPresence } from './presence.js';
export type { BotCapability, BotScheduleRequest, DiscordBotActions } from './actions.js';
export { StaleCache, type StaleCacheOptions } from './stale-cache.js';

import { createHash } from 'node:crypto';
import { StaleCache } from './stale-cache.js';

import { isEntitlementActive } from '@osutourney/billing';
import { discordTimestamp, parseEntityId, readTournamentLanguage, type TournamentLanguage } from '@osutourney/contracts';
import {
  auditLogs, bracketNodes, brackets, divisions, editions, entitlements, jobRuns, lobbies, mappools, matches, phases, players,
  rounds, scheduleRequests, staffMembers, teams, tournaments, users, type Database,
} from '@osutourney/database';
import {
  canTransitionEditionStatus,
  type EditionStatus,
} from '@osutourney/edition';
import { isDomainError } from '@osutourney/domain-kit';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import type { BotCapability, DiscordBotActions } from './actions.js';
import { domainErrorText } from './domain-errors.js';
import { BOT_TEXTS, type Reply } from './replies.js';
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

type InteractionOption = { name: string; value?: string | number | boolean; options?: InteractionOption[] };
export type DiscordInteraction = {
  type: number;
  guild_id?: string;
  /** `permissions` of the member in the server, signed by Discord with the rest. */
  member?: { user?: { id?: string }; permissions?: string };
  user?: { id?: string };
  data?: { name?: string; options?: InteractionOption[] };
  /** Language of the Discord client of the member, such as `es-ES`. */
  locale?: string;
};

function slashEntityId(value: string | number | boolean | undefined): number | null {
  return typeof value === 'boolean' ? null : parseEntityId(value);
}
type QueueLike = { add(name: string, data: unknown, options?: { jobId?: string }): Promise<{ id?: string }> };

/** Discord rejects the whole answer past this length. */
const MESSAGE_MAX = 2000;

function fitMessage(content: string): string {
  if (content.length <= MESSAGE_MAX) return content;
  const lines = content.split('\n');
  const kept: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (length + line.length + 1 > MESSAGE_MAX - 32) break;
    kept.push(line);
    length += line.length + 1;
  }
  return kept.length > 0 ? `${kept.join('\n')}\n… (+${lines.length - kept.length})` : `${content.slice(0, MESSAGE_MAX - 1)}…`;
}

const message = (content: string) => ({
  type: 4,
  // Names come from players: they must not ping anyone.
  data: { content: fitMessage(content), flags: 64, allowed_mentions: { parse: [] as string[] } },
});
/** The language is chosen when the command ends: see `languageOf`. */
const say = (reply: Reply): Reply => reply;
const required = (...names: string[]) => say((t) => t.required(...names));
const when = (date: Date | null) => (date ? ` · ${discordTimestamp(date)}` : '');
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
  'round.list', 'round.get',
  'mappool.list', 'mappool.get', 'mappool.publish', 'mappool.generate-pack',
  'bracket.list', 'bracket.get',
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
    private readonly actions: DiscordBotActions,
    private readonly verifyUrl: (language: TournamentLanguage) => string = () => '/settings',
    private readonly importQueue?: QueueLike,
    private readonly packQueue?: QueueLike,
  ) {}

  async handleInteraction(input: DiscordInteraction) {
    if (input.type === 1) return { type: 1 };
    if (input.type !== 2 || !input.data?.name) {
      return message(BOT_TEXTS[await this.languageOf(input)].unsupported);
    }

    const root = input.data.name;
    const first = input.data.options?.[0];
    const sub = first && botCommandCatalog.some((group) =>
      group.name === root && group.commands.some((entry) => entry.name === first.name))
      ? first
      : undefined;
    const path = sub ? `${root}.${sub.name}` : root;
    const options = sub?.options ?? input.data.options;
    try {
      const reply = await this.run(path, input, options);
      return message(reply(BOT_TEXTS[await this.languageOf(input)]));
    } catch (error) {
      if (isDomainError(error)) return message(domainErrorText(error.message, await this.languageOf(input)));
      throw error;
    }
  }

  /** The one of the tournament; without one, the reader's own, as only they see the answer. */
  private async languageOf(input: DiscordInteraction): Promise<TournamentLanguage> {
    const [row] = input.guild_id
      ? await this.db.select({ settings: tournaments.settings }).from(tournaments)
        .where(eq(tournaments.guild_id, input.guild_id)).limit(1)
      : [];
    return readTournamentLanguage(row?.settings) ?? (!input.locale || input.locale.startsWith('es') ? 'es' : 'en');
  }

  private linkFirst() {
    return say((t) => t.linkFirst(this.verifyUrl(t.language)));
  }

  private async run(path: string, input: DiscordInteraction, options?: InteractionOption[]): Promise<Reply> {
    switch (path) {
      case 'ping':
      case 'bot.ping':
        return say(() => 'Pong!');
      case 'bot.about':
        return say((t) => t.about);
      case 'help':
        return this.help();
      case 'me':
      case 'account.me':
        return this.me(input);
      case 'account.unlink':
        return this.unlink(input);
      case 'verify':
        return say((t) => t.link(this.verifyUrl(t.language)));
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
        return this.editionGet(input.guild_id, slashEntityId(option(options, 'id')));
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
        return this.roundGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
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
        return this.bracketGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'bracket-node.get':
        return this.bracketNodeGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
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
        return this.matchShow(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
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
        return say((t) => t.notImplemented(path));
    }
  }

  private help() {
    const groups = getBotCommandCatalog().groups;
    return say(() => groups.map((group) =>
      `**${group.name}**: ${group.commands.map((entry) => entry.name).join(', ')}`).join('\n'));
  }

  private async me(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return say((t) => t.noDiscordUser);
    const [user] = await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1);
    if (!user) return say((t) => t.noLinkedAccount(this.verifyUrl(t.language)));
    return say(() => `**${user.username}**${user.osuId ? ` · osu! ${user.osuId}` : ''}`);
  }

  private async unlink(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return say((t) => t.noDiscordUser);
    const [user] = await this.db.select().from(users).where(eq(users.discordId, discordId)).limit(1);
    if (!user) return say((t) => t.noLinkedAccount(this.verifyUrl(t.language)));
    await this.db.update(users).set({ discordId: null, updatedAt: new Date() }).where(eq(users.id, user.id));
    await this.audit('user.unlink_discord', 'user', user.id, user.id, { discordId: null });
    return say((t) => t.unlinked);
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
    if (rows.length === 0) return say((t) => t.empty.tournaments);
    return say(() => rows.map((row) => `**${row.name}** (\`${row.id}\`)`).join('\n'));
  }

  private async tournamentGet(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const [row] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, guildId)).limit(1);
    if (!row) return say((t) => t.notFound.tournament);
    return say((t) => `**${row.name}** · ${row.shortName}${row.active ? ` · ${t.active}` : ''}`);
  }

  private async tournamentCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    if (!input.guild_id) return say((t) => t.serverOnly);
    // There is no staff before the first edition: only who runs the server can claim it.
    if (!this.isServerAdmin(input)) return say((t) => t.adminOnly);
    const name = String(option(options, 'name') ?? '');
    const shortName = String(option(options, 'short_name') ?? option(options, 'shortName') ?? name.slice(0, 16));
    if (!name) return required('name');
    const [existing] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (existing) return say((t) => t.tournamentExists(existing.name));
    const [row] = await this.db.insert(tournaments).values({
      guild_id: input.guild_id, name, shortName, active: true,
    }).returning();
    await this.audit('tournament.create', 'tournament', row?.id, user.id, row);
    return row ? say((t) => t.tournamentCreated(row.name, row.id)) : say((t) => t.notFound.tournament);
  }

  private async tournamentUpdate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'manageAll');
    if (denied) return denied;
    if (!input.guild_id) return say((t) => t.serverOnly);
    const [row] = await this.db.select().from(tournaments).where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (!row) return say((t) => t.notFound.tournament);
    const name = option(options, 'name');
    const shortName = option(options, 'short_name') ?? option(options, 'shortName');
    const [updated] = await this.db.update(tournaments).set({
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof shortName === 'string' ? { shortName } : {}),
      updatedAt: new Date(),
    }).where(eq(tournaments.id, row.id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('tournament.update', 'tournament', row.id, user?.id, updated);
    return say((t) => t.updated(updated?.name ?? row.name));
  }

  private async register(input: DiscordInteraction) {
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const [existing] = await this.db.select().from(players)
      .where(and(eq(players.edition_id, edition.id), eq(players.user_id, user.id))).limit(1);
    if (existing) return say((t) => t.alreadyRegistered(edition.name));
    await this.actions.registerPlayer(edition.id, user.id);
    await this.syncPlayerDiscordRole(input.guild_id, edition, user);
    return say((t) => t.registered(user.username, edition.name));
  }

  private async teamList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(teams).where(eq(teams.edition_id, edition.id)).orderBy(asc(teams.seed));
    if (rows.length === 0) return say((t) => t.empty.teams);
    return say(() => rows.map((team) => `${team.seed ? `#${team.seed} ` : ''}**${team.name}**`).join('\n'));
  }

  private async teamGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [team] = await this.db.select().from(teams)
      .where(and(eq(teams.id, id), eq(teams.edition_id, edition.id))).limit(1);
    if (!team) return say((t) => t.notFound.team);
    return say((t) => `**${team.name}** · ${t.seed} ${team.seed ?? '—'} · \`${team.id}\``);
  }

  private async teamCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const name = String(option(options, 'name') ?? '');
    if (!name) return required('name');
    const memberNames = String(option(options, 'members') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
    const team = await this.actions.createTeam(edition.id, user.id, { name, memberNames });
    if (input.guild_id) await this.syncTeamDiscordRole(input.guild_id, team, user);
    return say((t) => t.teamCreated(team.name, team.id, memberNames.length > 0));
  }

  private async teamInvite(input: DiscordInteraction, options?: InteractionOption[]) {
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const member = String(option(options, 'player') ?? '').trim();
    if (!member) return required('player');
    await this.actions.invitePlayer(edition.id, user.id, member);
    return say((t) => t.inviteSent(member));
  }

  private async playerGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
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

  private async staffList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({ staff: staffMembers, user: users }).from(staffMembers)
      .innerJoin(users, eq(staffMembers.user_id, users.id))
      .where(and(eq(staffMembers.edition_id, edition.id), eq(staffMembers.active, true)));
    if (rows.length === 0) return say((t) => t.empty.staff);
    return say(() => rows.map(({ staff, user }) => {
      const roles = Array.isArray(staff.roles) ? staff.roles.join(', ') : 'staff';
      return `**${user.username}** · ${roles}`;
    }).join('\n'));
  }

  private async staffAdd(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    const actor = await this.linkedUser(input);
    if (!edition || !actor) return say((t) => t.noEdition);
    const userId = slashEntityId(option(options, 'user_id'));
    const role = String(option(options, 'role') ?? '');
    if (userId == null || !role) return required('user_id', 'role');
    await this.actions.setStaff(edition.id, userId, { roles: [role], active: true }, actor.id);
    return say((t) => t.staffAdded(userId, role));
  }

  private async staffRemove(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    const actor = await this.linkedUser(input);
    if (!edition || !actor) return say((t) => t.noEdition);
    const userId = slashEntityId(option(options, 'user_id'));
    if (userId == null) return required('user_id');
    await this.actions.setStaff(edition.id, userId, { active: false }, actor.id);
    return say((t) => t.staffRemoved(userId));
  }

  private async mappoolList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(mappools).where(eq(mappools.edition_id, edition.id));
    if (rows.length === 0) return say((t) => t.empty.mappools);
    return say((t) => rows.map((pool) => `**${pool.name}** · ${t.status(pool.status)} · \`${pool.id}\``).join('\n'));
  }

  private async mappoolGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [pool] = await this.db.select().from(mappools)
      .where(and(eq(mappools.id, id), eq(mappools.edition_id, edition.id))).limit(1);
    if (!pool) return say((t) => t.notFound.mappool);
    return say((t) => `**${pool.name}** · ${t.status(pool.status)}${pool.published && pool.status !== 'published' ? ` · ${t.published}` : ''}`);
  }

  private async mappoolPublish(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyMappools');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    if (!await this.ownMappool(input.guild_id, id)) return say((t) => t.notFound.mappool);
    const [pool] = await this.db.update(mappools).set({
      status: 'published', published: true, updatedAt: new Date(),
    }).where(eq(mappools.id, id)).returning();
    const user = await this.linkedUser(input);
    await this.audit('mappool.publish', 'mappool', pool?.id, user?.id, pool);
    return say((t) => (pool ? t.mappoolPublished(pool.name) : t.notFound.mappool));
  }

  private async mappoolGeneratePack(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyMappools');
    if (denied) return denied;
    if (!this.packQueue) return say((t) => t.packUnavailable);
    const donorDenied = await this.requireDonor(input.guild_id);
    if (donorDenied) return donorDenied;
    const mappoolId = slashEntityId(option(options, 'id'));
    if (!mappoolId) return required('id');
    if (!await this.ownMappool(input.guild_id, mappoolId)) return say((t) => t.notFound.mappool);
    const event_id = crypto.randomUUID();
    const [run] = await this.db.insert(jobRuns).values({
      jobName: 'mappool.generate-pack', status: 'queued', input: { event_id, mappool_id: mappoolId },
    }).returning();
    if (!run) return say((t) => t.jobFailed);
    await this.packQueue.add('generate-pack', {
      event_id, mappool_id: mappoolId, job_run_id: run.id,
    }, { jobId: event_id });
    await this.audit('mappool.generate_pack.enqueue', 'mappool', mappoolId, undefined, { event_id });
    return say((t) => t.packQueued(mappoolId));
  }

  private async requireDonor(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const [row] = await this.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.guild_id, guildId))
      .limit(1);
    if (!guildHasActiveDonation(row)) {
      return say((t) => t.packNeedsDonation);
    }
    return null;
  }

  private async roundList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({
      round: rounds,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)))
      .orderBy(asc(rounds.index));
    if (rows.length === 0) return say((t) => t.empty.rounds);
    return say((t) => rows.map(({ round, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? t.edition;
      return `**${scope} / ${round.name}** · \`${round.id}\``;
    }).join('\n'));
  }

  private async roundGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
    const [row] = edition ? await this.db.select({ round: rounds }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(and(eq(rounds.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1) : [];
    if (!row) return say((t) => t.notFound.round);
    return say((t) => `**${row.round.name}** · ${t.index} ${row.round.index} · \`${row.round.id}\``);
  }

  private async bracketList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({
      bracket: brackets,
      phaseName: phases.name,
      divisionName: divisions.name,
    }).from(brackets)
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id)));
    if (rows.length === 0) return say((t) => t.empty.brackets);
    return say((t) => rows.map(({ bracket, phaseName, divisionName }) => {
      const scope = divisionName ?? phaseName ?? t.edition;
      return `**${bracket.name}** · ${bracket.type} · ${scope} · \`${bracket.id}\``;
    }).join('\n'));
  }

  private async bracketGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
    const [row] = edition ? await this.db.select({ bracket: brackets }).from(brackets)
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .where(and(eq(brackets.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1) : [];
    if (!row) return say((t) => t.notFound.bracket);
    return say(() => `**${row.bracket.name}** · ${row.bracket.type} · \`${row.bracket.id}\``);
  }

  private async bracketNodeGet(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const node = await this.ownNode(guildId, id);
    if (!node) return say((t) => t.notFound.node);
    const state = node.state as Record<string, unknown>;
    return say((t) =>
      `${t.node} \`${node.id}\` · ${t.index} ${node.index}`
      + `${state.home_team_id ? ` · ${t.home} ${state.home_team_id}` : ''}`
      + `${state.away_team_id ? ` · ${t.away} ${state.away_team_id}` : ''}`
      + `${state.winner_team_id ? ` · ${t.winner} ${state.winner_team_id}` : ''}`,
    );
  }

  private async bracketNodeAdvance(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyBracketNodes');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return required('id', 'winner_team_id');
    const user = await this.linkedUser(input);
    if (!user || !await this.ownNode(input.guild_id, id)) return say((t) => t.notFound.node);
    await this.actions.advanceNode(id, winner, user.id);
    return say((t) => t.nodeAdvanced(id, winner));
  }

  private async editionList(guildId?: string) {
    if (!guildId) return say((t) => t.serverOnly);
    const rows = await this.db.select({ edition: editions })
      .from(tournaments)
      .innerJoin(editions, eq(editions.tournament_id, tournaments.id))
      .where(eq(tournaments.guild_id, guildId))
      .orderBy(desc(editions.index));
    if (rows.length === 0) return say((t) => t.empty.editions);
    return say((t) => rows.map(({ edition }) => `#${edition.index} **${edition.name}** (${t.editionStatus(edition.status)})`).join('\n'));
  }

  private async editionGet(guildId: string | undefined, id: number | null) {
    const edition = id && guildId
      ? (await this.db.select({ edition: editions }).from(editions)
        .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
        .where(and(eq(editions.id, id), eq(tournaments.guild_id, guildId))).limit(1))[0]?.edition
      : await this.activeEdition(guildId);
    if (!edition) return say((t) => t.notFound.edition);
    return say((t) => `**${edition.name}** · ${t.editionStatus(edition.status)} · ${edition.gamemode}`);
  }

  private async editionCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    if (!input.guild_id) return say((t) => t.serverOnly);
    // The first edition has no staff yet.
    if (!this.isServerAdmin(input)) {
      const denied = await this.requirePermission(input, 'manageAll');
      if (denied) return denied;
    }
    const [tournament] = await this.db.select().from(tournaments)
      .where(eq(tournaments.guild_id, input.guild_id)).limit(1);
    if (!tournament) return say((t) => t.createTournamentFirst);
    const name = String(option(options, 'name') ?? '');
    if (!name) return required('name');
    const existing = await this.db.select({ index: editions.index }).from(editions)
      .where(eq(editions.tournament_id, tournament.id)).orderBy(desc(editions.index)).limit(1);
    const index = (existing[0]?.index ?? 0) + 1;
    const [edition] = await this.db.insert(editions).values({
      tournament_id: tournament.id, name, index, status: 'draft', gamemode: 'osu',
    }).returning();
    const user = await this.linkedUser(input);
    await this.audit('edition.create', 'edition', edition?.id, user?.id, edition);
    return say((t) => (edition ? t.editionCreated(edition.name, edition.id) : t.notFound.edition));
  }

  private async lobbyList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(lobbies)
      .where(eq(lobbies.edition_id, edition.id))
      .orderBy(desc(lobbies.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.lobbies);
    return say((t) => rows.map((lobby) => `**${lobby.name}** · ${t.status(lobby.status)} · \`${lobby.id}\``).join('\n'));
  }

  private async lobbyShow(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [lobby] = await this.db.select().from(lobbies)
      .where(and(eq(lobbies.id, id), eq(lobbies.edition_id, edition.id))).limit(1);
    if (!lobby) return say((t) => t.notFound.lobby);
    return say((t) => `**${lobby.name}** · ${t.status(lobby.status)}${lobby.externalId ? ` · osu! ${lobby.externalId}` : ''}`);
  }

  private async lobbyCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const name = String(option(options, 'name') ?? 'Lobby');
    const roundOption = option(options, 'round_id');
    const roundId = slashEntityId(roundOption);
    if (roundOption !== undefined) {
      const [round] = roundId == null ? [] : await this.db.select({ id: rounds.id }).from(rounds)
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .where(and(eq(rounds.id, roundId), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
        .limit(1);
      if (!round) return say((t) => t.notFound.round);
    }
    const [lobby] = await this.db.insert(lobbies).values({
      edition_id: edition.id,
      name,
      round_id: roundId,
      status: 'scheduled',
    }).returning();
    const user = await this.linkedUser(input);
    await this.audit('lobby.create', 'lobby', lobby?.id, user?.id, lobby, { edition_id: edition.id });
    return say((t) => (lobby ? t.lobbyCreated(lobby.name, lobby.id) : t.notFound.lobby));
  }

  private async lobbySchedule(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (id == null || !scheduleAt) return required('id', 'schedule_at');
    if (Number.isNaN(new Date(scheduleAt).getTime())) return say((t) => t.invalidDate('schedule_at'));
    const before = await this.ownLobby(input.guild_id, id);
    if (!before) return say((t) => t.notFound.lobby);
    const at = new Date(scheduleAt);
    // Correcting the time of a played lobby must not open it again.
    const played = ['closed', 'completed'].includes(before.status);
    const [lobby] = await this.db.update(lobbies).set({
      scheduledAt: at, ...(played ? {} : { status: 'scheduled' }), updatedAt: new Date(),
    }).where(eq(lobbies.id, id)).returning();
    await this.db.update(matches).set({ scheduledAt: at, updatedAt: new Date() }).where(eq(matches.lobby_id, id));
    const user = await this.linkedUser(input);
    await this.audit('lobby.schedule', 'lobby', lobby?.id, user?.id, lobby);
    return say((t) => (lobby ? t.lobbyScheduled(lobby.name, discordTimestamp(new Date(scheduleAt))) : t.notFound.lobby));
  }

  private async lobbyLockScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyScores');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const lockedRaw = option(options, 'locked');
    if (id == null || typeof lockedRaw !== 'boolean') return required('id', 'locked');
    const lobby = await this.ownLobby(input.guild_id, id);
    if (!lobby) return say((t) => t.notFound.lobby);
    await this.mergeLobbySettings(id, { scoresLocked: lockedRaw });
    const user = await this.linkedUser(input);
    await this.audit('lobby.lock-scores', 'lobby', id, user?.id, { scoresLocked: lockedRaw });
    return say((t) => t.scoresLocked(id, lockedRaw));
  }

  private async lobbySetReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const userId = slashEntityId(option(options, 'user_id'));
    if (id == null || userId == null) return required('id', 'user_id');
    return this.patchLobbyStaff(input, id, 'referee', userId, 'assign');
  }

  private async lobbyClaimReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'joinLobbyAsReferee');
    if (denied) return denied;
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'join');
  }

  private async lobbyLeaveReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'joinLobbyAsReferee');
    if (denied) return denied;
    const user = await this.linkedUser(input);
    if (!user) return this.linkFirst();
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'leave');
  }

  private async lobbySetOsuLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const osuLobbyId = String(option(options, 'osu_lobby_id') ?? '');
    if (id == null || !osuLobbyId) return required('id', 'osu_lobby_id');
    const lobby = await this.ownLobby(input.guild_id, id);
    if (!lobby) return say((t) => t.notFound.lobby);
    const updated = await this.mergeLobbySettings(id, {
      osuLobbyId,
      osuLobbyUrl: `https://osu.ppy.sh/matches/${osuLobbyId}`,
    }, { externalId: osuLobbyId });
    const user = await this.linkedUser(input);
    await this.audit('lobby.set-osu-lobby', 'lobby', id, user?.id, updated);
    return say((t) => t.lobbyLinked(id, osuLobbyId));
  }

  private async patchLobbyStaff(
    input: DiscordInteraction,
    lobbyId: number,
    role: 'referee',
    userId: number,
    mode: 'assign' | 'join' | 'leave',
  ) {
    const lobby = await this.ownLobby(input.guild_id, lobbyId);
    if (!lobby) return say((t) => t.notFound.lobby);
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
    await this.mergeLobbySettings(lobbyId, { [idKey]: next[0] ?? null, [idsKey]: next });
    const actor = await this.linkedUser(input);
    await this.audit(`lobby.${mode}-${role}`, 'lobby', lobbyId, actor?.id, { [idKey]: next[0] ?? null, [idsKey]: next });
    return say((t) => t.lobbyRefereeUpdated(lobbyId));
  }

  private async importScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyScores');
    if (denied) return denied;
    if (!this.importQueue) return say((t) => t.importUnavailable);
    const lobbyId = slashEntityId(option(options, 'lobby_id') ?? option(options, 'id'));
    const osuMatchId = option(options, 'osu_match_id') ?? option(options, 'osu-match-id');
    const raw = option(options, 'payload');
    if (lobbyId == null) return required('lobby_id');
    if (!await this.ownLobby(input.guild_id, lobbyId)) return say((t) => t.notFound.lobby);
    let payload: unknown;
    if (typeof raw === 'string') {
      try {
        payload = JSON.parse(raw);
      } catch {
        return say((t) => t.invalidJson);
      }
    } else if (typeof osuMatchId === 'string' && osuMatchId) {
      payload = { osuMatchId };
    } else {
      return say((t) => t.importNeedsSource);
    }
    const event_id = crypto.randomUUID();
    // The worker writes the job run when it takes the job; one from here would stay queued for good.
    await this.importQueue.add('import', { event_id, lobby_id: lobbyId, payload }, { jobId: event_id });
    await this.audit('lobby.import_scores.enqueue', 'lobby', lobbyId, undefined, { event_id });
    return say((t) => t.importQueued(lobbyId));
  }

  private async matchList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.matches);
    return say((t) => rows.map((match) =>
      `\`${match.id}\` · ${t.status(match.status)}${when(match.scheduledAt)}`).join('\n'));
  }

  private async matchShow(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const match = await this.ownMatch(guildId, id);
    if (!match) return say((t) => t.notFound.match);
    return say((t) =>
      `${t.match} \`${match.id}\` · ${t.status(match.status)}`
      + `${match.home_team_id ? ` · ${t.home} ${match.home_team_id}` : ''}`
      + `${match.away_team_id ? ` · ${t.away} ${match.away_team_id}` : ''}`
      + `${match.winner_team_id ? ` · ${t.winner} ${match.winner_team_id}` : ''}`,
    );
  }

  private async matchForfeit(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return required('id', 'winner_team_id');
    const user = await this.linkedUser(input);
    const match = await this.ownMatch(input.guild_id, id);
    if (!user || !match) return say((t) => t.notFound.match);
    if (!match.lobby_id) return say((t) => t.matchWithoutLobby);
    if (winner !== match.home_team_id && winner !== match.away_team_id) return say((t) => t.teamNotInMatch);
    await this.actions.forfeitLobby(match.lobby_id, winner, user.id);
    return say((t) => t.forfeitRecorded(match.id));
  }

  private async scheduleList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.schedule);
    return say((t) => rows.map((match) =>
      `\`${match.id}\` · ${t.status(match.status)}${when(match.scheduledAt)}`).join('\n'));
  }

  private dbPair() {
    return { dbRead: this.db, dbWrite: this.db };
  }

  private async scheduleJoinLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) {
      return !user ? this.linkFirst() : say((t) => t.noEdition);
    }
    const lobbyId = slashEntityId(option(options, 'lobby_id'));
    if (lobbyId == null) return required('lobby_id');
    const teamOpt = slashEntityId(option(options, 'team_id'));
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
    return say((t) => t.qualifierJoined(String(lobby.name ?? lobby.id), lobby.id));
  }

  private async scheduleSwitchLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) {
      return !user ? this.linkFirst() : say((t) => t.noEdition);
    }
    const lobbyId = slashEntityId(option(options, 'lobby_id'));
    if (lobbyId == null) return required('lobby_id');
    const fromLobbyId = slashEntityId(option(options, 'from_lobby_id'));
    const teamOpt = slashEntityId(option(options, 'team_id'));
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
    return say((t) => t.qualifierSwitched(String(lobby.name ?? lobby.id), lobby.id));
  }

  private async proposeLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return !user ? this.linkFirst() : say((t) => t.noEdition);
    const roundId = slashEntityId(option(options, 'round_id'));
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (roundId == null || !scheduleAt) return required('round_id', 'schedule_at');
    if (Number.isNaN(new Date(scheduleAt).getTime())) return say((t) => t.invalidDate('schedule_at'));
    const teamId = slashEntityId(option(options, 'team_id'));
    const request = await this.actions.requestSchedule({
      edition_id: edition.id,
      team_id: await resolveEditionTeamForUser(this.db, edition.id, user.id, teamId),
      requested_by: user.id,
      kind: 'qualifier_propose_lobby',
      payload: { round_id: roundId, schedule_at: scheduleAt, name: option(options, 'name') ?? 'Qualifier lobby' },
    });
    return say((t) => t.lobbyProposed(request.id));
  }

  private async scheduleRequest(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return !user ? this.linkFirst() : say((t) => t.noEdition);
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (!scheduleAt) return required('schedule_at');
    if (Number.isNaN(new Date(scheduleAt).getTime())) return say((t) => t.invalidDate('schedule_at'));
    const matchOption = option(options, 'match_id');
    let nodeId: number | null = null;
    if (matchOption !== undefined) {
      const matchId = slashEntityId(matchOption);
      nodeId = matchId == null ? null : (await this.ownMatch(input.guild_id, matchId))?.bracket_node_id ?? null;
      if (nodeId == null) return say((t) => t.notFound.match);
    }
    const request = await this.actions.requestSchedule({
      edition_id: edition.id,
      team_id: null,
      requested_by: user.id,
      kind: 'bracket_propose_time',
      payload: { schedule_at: scheduleAt, ...(nodeId != null ? { bracket_node_id: nodeId } : {}) },
    });
    return say((t) => t.scheduleRequested(request.id));
  }

  private async scheduleConfirm(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    const edition = await this.activeEdition(input.guild_id);
    const [request] = edition ? await this.db.select({ id: scheduleRequests.id }).from(scheduleRequests)
      .where(and(eq(scheduleRequests.id, id), eq(scheduleRequests.edition_id, edition.id))).limit(1) : [];
    if (!request) return say((t) => t.notFound.scheduleRequest);
    await this.actions.approveSchedule(id);
    return say((t) => t.scheduleConfirmed(id));
  }

  private async rosterList(guildId?: string) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select({ player: players, user: users, team: teams }).from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .leftJoin(teams, eq(players.team_id, teams.id))
      .where(eq(players.edition_id, edition.id));
    if (rows.length === 0) return say((t) => t.empty.players);
    return say((t) => rows.map(({ player, user, team }) =>
      `**${user.username}** · ${team?.name ?? t.freeAgent} · ${t.status(player.status)}`).join('\n'));
  }

  /** `open` starts the registration and `close` moves to the next stage, one at a time as in the web. */
  private async editionLifecycle(input: DiscordInteraction, action: 'open' | 'close') {
    const edition = await this.activeEdition(input.guild_id);
    if (!edition) return say((t) => t.noEdition);
    const next: Record<string, string | undefined> = action === 'open'
      ? { draft: 'registration' }
      : { registration: 'screening', active: 'completed' };
    const status = next[edition.status];
    if (!status) return say((t) => (action === 'open' ? t.cannotOpen : t.cannotClose)(t.editionStatus(edition.status)));
    return this.setEditionStatus(input, [{ name: 'status', value: status }]);
  }

  private async setEditionStatus(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.requirePermission(input, 'manageAll');
    if (denied) return denied;
    const edition = await this.activeEdition(input.guild_id);
    const status = String(option(options, 'status') ?? '');
    if (!edition) return say((t) => t.noEdition);
    if (!status) return required('status');
    if (!validStatusTransition(edition.status, status)) return say((t) => t.invalidTransition(t.editionStatus(edition.status), t.editionStatus(status)));
    await this.actions.setEditionStatus(edition.id, status);
    return say((t) => t.editionStatusSet(edition.name, t.editionStatus(status)));
  }

  /** Undefined when the member may run the command in the current edition of the server. */
  private async requirePermission(input: DiscordInteraction, capability: BotCapability) {
    const edition = await this.activeEdition(input.guild_id);
    const user = await this.linkedUser(input);
    if (!edition || !user) return say((t) => t.needsEditionAndAccount);
    if (this.isServerAdmin(input) || await this.actions.hasCapability(edition.id, user.id, capability)) return undefined;
    return say((t) => t.noPermission);
  }

  private isServerAdmin(input: DiscordInteraction) {
    return isDiscordAdminPermissions(input.member?.permissions ?? '0');
  }

  /** The lobby, only when it belongs to the current edition of the server. */
  /** Writes only these keys: the autoreferee and the dashboard save theirs in the same settings. */
  private async mergeLobbySettings(id: number, values: Record<string, unknown>, columns: { externalId?: string } = {}) {
    const [row] = await this.db.update(lobbies).set({
      ...columns,
      settings: sql`coalesce(${lobbies.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
      updatedAt: new Date(),
    }).where(eq(lobbies.id, id)).returning();
    return row;
  }

  private async ownLobby(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(lobbies)
      .where(and(eq(lobbies.id, id), eq(lobbies.edition_id, edition.id))).limit(1))[0];
  }

  private async ownMappool(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(mappools)
      .where(and(eq(mappools.id, id), eq(mappools.edition_id, edition.id))).limit(1))[0];
  }

  private async ownNode(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    const [row] = await this.db.select({ node: bracketNodes }).from(bracketNodes)
      .innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
      .leftJoin(divisions, eq(brackets.division_id, divisions.id))
      .leftJoin(phases, eq(brackets.phase_id, phases.id))
      .where(and(eq(bracketNodes.id, id), or(eq(divisions.edition_id, edition.id), eq(phases.edition_id, edition.id))))
      .limit(1);
    return row?.node;
  }

  private async ownMatch(guildId: string | undefined, id: number) {
    const edition = await this.activeEdition(guildId);
    if (!edition) return undefined;
    return (await this.db.select().from(matches)
      .where(and(eq(matches.id, id), eq(matches.edition_id, edition.id))).limit(1))[0];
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
