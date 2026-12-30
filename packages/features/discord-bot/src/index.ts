import type { BotFollows, DiscordBotData } from './sources.js';
export * from './application/bot-commands.catalog.js';
export * from './application/edition-role-sync.js';
export { DiscordRoleSync } from './application/role-sync.js';
export { handleRosterEffect } from './application/roster-effects.js';
export type { RoleSyncSources } from './sources.js';
export { verifyDiscordInteractionRequest } from './domain/verify-interaction.js';
export { startDiscordPresence } from './application/presence.js';
export type { BotFollows, DiscordBotData, DiscordBotSources, DiscordBotWrites } from './sources.js';
export type { BotCapability, BotScheduleRequest, DiscordBotActions } from './application/actions.js';
export { StaleCache, type StaleCacheOptions } from './application/stale-cache.js';

import { FollowCommands } from './application/commands/follow-commands.js';
import { createLogger } from '@osutourney/observability';
import { respondInTime } from './application/respond-in-time.js';
import { readTournamentLanguage, type TournamentLanguage } from '@osutourney/contracts/tournament-language';
import { isDomainError } from '@osutourney/domain-kit';

import type { DiscordBotActions } from './application/actions.js';
import { domainErrorText } from './domain/domain-errors.js';
import { BOT_TEXTS, type Reply } from './domain/replies.js';
import { botCommandCatalog, getBotCommandCatalog } from './application/bot-commands.catalog.js';
import {
  type InteractionOption,
  type DiscordInteraction,
  slashEntityId,
  type QueueLike,
  message,
  say,
  option,
} from './application/bot-support.js';
import { BotAccess } from './application/commands/bot-access.js';
import { TournamentCommands } from './application/commands/tournament-commands.js';
import { RosterCommands } from './application/commands/roster-commands.js';
import { CompetitionCommands } from './application/commands/competition-commands.js';
import { LobbyCommands } from './application/commands/lobby-commands.js';
import { ScheduleCommands } from './application/commands/schedule-commands.js';
export { implementedBotCommandPaths, listMissingBotCommandHandlers, validStatusTransition } from './application/bot-support.js';
export type { DiscordInteraction } from './application/bot-support.js';

export {
  registerDiscordApplicationCommands,
  toDiscordRegistrationPayloads,
} from './application/bot-commands.catalog.js';

const log = createLogger('discord-bot');

export class DiscordBotService {
  private readonly access: BotAccess;
  private readonly tournaments: TournamentCommands;
  private readonly roster: RosterCommands;
  private readonly competition: CompetitionCommands;
  private readonly lobbies: LobbyCommands;
  private readonly schedule: ScheduleCommands;
  private readonly follow: FollowCommands;

  constructor(
    private readonly actions: DiscordBotActions,
    follows: BotFollows,
    private readonly sources: DiscordBotData,
    private readonly verifyUrl: (language: TournamentLanguage) => string = () => '/settings',
    private readonly importQueue?: QueueLike,
    private readonly packQueue?: QueueLike,
    private readonly botToken = '',
  ) {
    this.access = new BotAccess(this.actions, this.sources, this.verifyUrl);
    this.tournaments = new TournamentCommands(this.actions, this.sources, this.access);
    this.roster = new RosterCommands(this.actions, this.sources, this.botToken, this.access);
    this.competition = new CompetitionCommands(this.actions, this.sources, this.packQueue, this.access);
    this.lobbies = new LobbyCommands(this.actions, this.sources, this.importQueue, this.access);
    this.schedule = new ScheduleCommands(this.sources, this.actions, this.access);
    this.follow = new FollowCommands(this.sources, this.access, follows);
  }

  async handleInteraction(input: DiscordInteraction) {
    if (input.type === 1) return { type: 1 };
    return respondInTime(input, this.answer(input), (error) => log.error('discord.interaction.failed', { error: String(error) }));
  }

  private async answer(input: DiscordInteraction) {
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
    const [row] = input.guild_id ? await this.sources.guildTournaments(input.guild_id) : [];
    return readTournamentLanguage(row?.settings) ?? (!input.locale || input.locale.startsWith('es') ? 'es' : 'en');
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
        return this.tournaments.tournamentList(input.guild_id);
      case 'tournament.get':
        return this.tournaments.tournamentGet(input.guild_id);
      case 'tournament.create':
        return this.tournaments.tournamentCreate(input, options);
      case 'tournament.update':
        return this.tournaments.tournamentUpdate(input, options);
      case 'edition.list':
        return this.tournaments.editionList(input.guild_id);
      case 'edition.get':
        return this.tournaments.editionGet(input.guild_id, slashEntityId(option(options, 'id')));
      case 'edition.set-status':
        return this.tournaments.setEditionStatus(input, options);
      case 'edition.create':
        return this.tournaments.editionCreate(input, options);
      case 'edition.open':
        return this.tournaments.editionLifecycle(input, 'open');
      case 'edition.close':
        return this.tournaments.editionLifecycle(input, 'close');
      case 'follow.team':
        return this.follow.team(input, options);
      case 'follow.player':
        return this.follow.player(input, options);
      case 'follow.match':
        return this.follow.match(input, options);
      case 'follow.list':
        return this.follow.list(input);
      case 'follow.stop':
        return this.follow.stop(input, options);
      case 'team.list':
        return this.roster.teamList(input.guild_id);
      case 'team.get':
        return this.roster.teamGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'team.create':
        return this.roster.teamCreate(input, options);
      case 'team.invite':
        return this.roster.teamInvite(input, options);
      case 'player.list':
        return this.roster.rosterList(input.guild_id);
      case 'player.get':
        return this.roster.playerGet(input.guild_id, slashEntityId(option(options, 'id') ?? option(options, 'user_id')) ?? 0);
      case 'player.register':
        return this.roster.register(input);
      case 'staff.list':
        return this.tournaments.staffList(input.guild_id);
      case 'staff.add':
        return this.tournaments.staffAdd(input, options);
      case 'staff.remove':
        return this.tournaments.staffRemove(input, options);
      case 'round.list':
        return this.competition.roundList(input.guild_id);
      case 'round.get':
        return this.competition.roundGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'mappool.list':
        return this.competition.mappoolList(input.guild_id);
      case 'mappool.get':
        return this.competition.mappoolGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'mappool.publish':
        return this.competition.mappoolPublish(input, options);
      case 'mappool.generate-pack':
        return this.competition.mappoolGeneratePack(input, options);
      case 'bracket.list':
        return this.competition.bracketList(input.guild_id);
      case 'bracket.get':
        return this.competition.bracketGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'bracket-node.get':
        return this.competition.bracketNodeGet(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'bracket-node.advance':
        return this.competition.bracketNodeAdvance(input, options);
      case 'lobby.list':
        return this.lobbies.lobbyList(input.guild_id);
      case 'lobby.show':
        return this.lobbies.lobbyShow(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'lobby.create':
        return this.lobbies.lobbyCreate(input, options);
      case 'lobby.schedule':
        return this.lobbies.lobbySchedule(input, options);
      case 'lobby.lock-scores':
        return this.lobbies.lobbyLockScores(input, options);
      case 'lobby.set-referee':
        return this.lobbies.lobbySetReferee(input, options);
      case 'lobby.claim-referee':
        return this.lobbies.lobbyClaimReferee(input, options);
      case 'lobby.leave-referee':
        return this.lobbies.lobbyLeaveReferee(input, options);
      case 'lobby.set-osu-lobby':
        return this.lobbies.lobbySetOsuLobby(input, options);
      case 'lobby.import-scores':
        return this.lobbies.importScores(input, options);
      case 'match.list':
        return this.lobbies.matchList(input.guild_id);
      case 'match.show':
        return this.lobbies.matchShow(input.guild_id, slashEntityId(option(options, 'id')) ?? 0);
      case 'match.forfeit':
        return this.lobbies.matchForfeit(input, options);
      case 'schedule.list':
        return this.schedule.scheduleList(input.guild_id);
      case 'schedule.propose-lobby':
        return this.schedule.proposeLobby(input, options);
      case 'schedule.join-lobby':
        return this.schedule.scheduleJoinLobby(input, options);
      case 'schedule.switch-lobby':
        return this.schedule.scheduleSwitchLobby(input, options);
      case 'schedule.request':
        return this.schedule.scheduleRequest(input, options);
      case 'schedule.confirm':
        return this.schedule.scheduleConfirm(input, options);
      case 'roster.list':
        return this.roster.rosterList(input.guild_id);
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
    const user = await this.sources.userByDiscordId(discordId);
    if (!user) return say((t) => t.noLinkedAccount(this.verifyUrl(t.language)));
    return say(() => `**${user.username}**${user.osuId ? ` · osu! ${user.osuId}` : ''}`);
  }

  private async unlink(input: DiscordInteraction) {
    const discordId = input.member?.user?.id ?? input.user?.id;
    if (!discordId) return say((t) => t.noDiscordUser);
    const user = await this.sources.userByDiscordId(discordId);
    if (!user) return say((t) => t.noLinkedAccount(this.verifyUrl(t.language)));
    await this.sources.unlinkDiscord(user.id);
    await this.access.audit('user.unlink_discord', 'user', user.id, user.id, { discordId: null });
    return say((t) => t.unlinked);
  }
}

export * from './application/guild-service.js';
