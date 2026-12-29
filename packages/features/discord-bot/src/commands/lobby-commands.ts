import { insertLobby, rescheduleMatchOfLobby, updateLobbyRow } from '@osutourney/competition';
import { discordTimestamp } from '@osutourney/contracts/tournament-language';
import { divisions, lobbies, matches, phases, rounds, type Database } from '@osutourney/database';
import { and, asc, desc, eq, or } from 'drizzle-orm';
import type { DiscordBotActions } from '../actions.js';
import {
  type InteractionOption,
  type DiscordInteraction,
  slashEntityId,
  type QueueLike,
  say,
  required,
  when,
  option,
} from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** Lobbies and matches on match day. */
export class LobbyCommands {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly importQueue: QueueLike | undefined,
    private readonly access: BotAccess,
  ) {}

  async lobbyList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(lobbies)
      .where(eq(lobbies.edition_id, edition.id))
      .orderBy(desc(lobbies.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.lobbies);
    return say((t) => rows.map((lobby) => `**${lobby.name}** · ${t.status(lobby.status)} · \`${lobby.id}\``).join('\n'));
  }

  async lobbyShow(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const [lobby] = await this.db.select().from(lobbies)
      .where(and(eq(lobbies.id, id), eq(lobbies.edition_id, edition.id))).limit(1);
    if (!lobby) return say((t) => t.notFound.lobby);
    return say((t) => `**${lobby.name}** · ${t.status(lobby.status)}${lobby.externalId ? ` · osu! ${lobby.externalId}` : ''}`);
  }

  async lobbyCreate(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const edition = await this.access.activeEdition(input.guild_id);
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
    const [lobby] = await insertLobby(this.db, {
      edition_id: edition.id,
      name,
      round_id: roundId,
      status: 'scheduled',
    }).returning();
    const user = await this.access.linkedUser(input);
    await this.access.audit('lobby.create', 'lobby', lobby?.id, user?.id, lobby, { edition_id: edition.id });
    return say((t) => (lobby ? t.lobbyCreated(lobby.name, lobby.id) : t.notFound.lobby));
  }

  async lobbySchedule(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (id == null || !scheduleAt) return required('id', 'schedule_at');
    if (Number.isNaN(new Date(scheduleAt).getTime())) return say((t) => t.invalidDate('schedule_at'));
    const before = await this.access.ownLobby(input.guild_id, id);
    if (!before) return say((t) => t.notFound.lobby);
    const at = new Date(scheduleAt);
    // Correcting the time of a played lobby must not open it again.
    const played = ['closed', 'completed', 'forfeit'].includes(before.status);
    const [lobby] = await updateLobbyRow(this.db, id, { scheduledAt: at, ...(played ? {} : { status: 'scheduled' }) }).returning();
    await rescheduleMatchOfLobby(this.db, id, at);
    const user = await this.access.linkedUser(input);
    await this.access.audit('lobby.schedule', 'lobby', lobby?.id, user?.id, lobby);
    return say((t) => (lobby ? t.lobbyScheduled(lobby.name, discordTimestamp(new Date(scheduleAt))) : t.notFound.lobby));
  }

  async lobbyLockScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyScores');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const lockedRaw = option(options, 'locked');
    if (id == null || typeof lockedRaw !== 'boolean') return required('id', 'locked');
    const lobby = await this.access.ownLobby(input.guild_id, id);
    if (!lobby) return say((t) => t.notFound.lobby);
    await this.access.mergeLobbySettings(id, { scoresLocked: lockedRaw });
    const user = await this.access.linkedUser(input);
    await this.access.audit('lobby.lock-scores', 'lobby', id, user?.id, { scoresLocked: lockedRaw });
    return say((t) => t.scoresLocked(id, lockedRaw));
  }

  async lobbySetReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const userId = slashEntityId(option(options, 'user_id'));
    if (id == null || userId == null) return required('id', 'user_id');
    return this.patchLobbyStaff(input, id, 'referee', userId, 'assign');
  }

  async lobbyClaimReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'joinLobbyAsReferee');
    if (denied) return denied;
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'join');
  }

  async lobbyLeaveReferee(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'joinLobbyAsReferee');
    if (denied) return denied;
    const user = await this.access.linkedUser(input);
    if (!user) return this.access.linkFirst();
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    return this.patchLobbyStaff(input, id, 'referee', user.id, 'leave');
  }

  async lobbySetOsuLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const osuLobbyId = String(option(options, 'osu_lobby_id') ?? '');
    if (id == null || !osuLobbyId) return required('id', 'osu_lobby_id');
    const lobby = await this.access.ownLobby(input.guild_id, id);
    if (!lobby) return say((t) => t.notFound.lobby);
    const updated = await this.access.mergeLobbySettings(id, {
      osuLobbyId,
      osuLobbyUrl: `https://osu.ppy.sh/matches/${osuLobbyId}`,
    }, { externalId: osuLobbyId });
    const user = await this.access.linkedUser(input);
    await this.access.audit('lobby.set-osu-lobby', 'lobby', id, user?.id, updated);
    return say((t) => t.lobbyLinked(id, osuLobbyId));
  }

  private async patchLobbyStaff(
    input: DiscordInteraction,
    lobbyId: number,
    role: 'referee',
    userId: number,
    mode: 'assign' | 'join' | 'leave',
  ) {
    const lobby = await this.access.ownLobby(input.guild_id, lobbyId);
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
    await this.access.mergeLobbySettings(lobbyId, { [idKey]: next[0] ?? null, [idsKey]: next });
    const actor = await this.access.linkedUser(input);
    await this.access.audit(`lobby.${mode}-${role}`, 'lobby', lobbyId, actor?.id, { [idKey]: next[0] ?? null, [idsKey]: next });
    return say((t) => t.lobbyRefereeUpdated(lobbyId));
  }

  async importScores(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyScores');
    if (denied) return denied;
    if (!this.importQueue) return say((t) => t.importUnavailable);
    const lobbyId = slashEntityId(option(options, 'lobby_id') ?? option(options, 'id'));
    const osuMatchId = option(options, 'osu_match_id') ?? option(options, 'osu-match-id');
    const raw = option(options, 'payload');
    if (lobbyId == null) return required('lobby_id');
    if (!await this.access.ownLobby(input.guild_id, lobbyId)) return say((t) => t.notFound.lobby);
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
    await this.access.audit('lobby.import_scores.enqueue', 'lobby', lobbyId, undefined, { event_id });
    return say((t) => t.importQueued(lobbyId));
  }

  async matchList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.matches);
    return say((t) => rows.map((match) =>
      `\`${match.id}\` · ${t.status(match.status)}${when(match.scheduledAt)}`).join('\n'));
  }

  async matchShow(guildId: string | undefined, id: number) {
    if (!id) return required('id');
    const match = await this.access.ownMatch(guildId, id);
    if (!match) return say((t) => t.notFound.match);
    return say((t) =>
      `${t.match} \`${match.id}\` · ${t.status(match.status)}`
      + `${match.home_team_id ? ` · ${t.home} ${match.home_team_id}` : ''}`
      + `${match.away_team_id ? ` · ${t.away} ${match.away_team_id}` : ''}`
      + `${match.winner_team_id ? ` · ${t.winner} ${match.winner_team_id}` : ''}`,
    );
  }

  async matchForfeit(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    const winner = slashEntityId(option(options, 'winner_team_id'));
    if (id == null || winner == null) return required('id', 'winner_team_id');
    const user = await this.access.linkedUser(input);
    const match = await this.access.ownMatch(input.guild_id, id);
    if (!user || !match) return say((t) => t.notFound.match);
    if (!match.lobby_id) return say((t) => t.matchWithoutLobby);
    if (winner !== match.home_team_id && winner !== match.away_team_id) return say((t) => t.teamNotInMatch);
    await this.actions.forfeitLobby(match.lobby_id, winner, user.id);
    return say((t) => t.forfeitRecorded(match.id));
  }
}
