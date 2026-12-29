import { matches, scheduleRequests, type Database } from '@osutourney/database';
import { and, asc, eq } from 'drizzle-orm';
import type { DiscordBotActions } from '../actions.js';
import {
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
} from '@osutourney/product';
import {
  type InteractionOption,
  type DiscordInteraction,
  slashEntityId,
  say,
  required,
  when,
  option,
} from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

/** Players agreeing on when to play. */
export class ScheduleCommands {
  constructor(
    private readonly db: Database,
    private readonly actions: DiscordBotActions,
    private readonly access: BotAccess,
  ) {}

  async scheduleList(guildId?: string) {
    const edition = await this.access.activeEdition(guildId);
    if (!edition) return say((t) => t.noEdition);
    const rows = await this.db.select().from(matches)
      .where(eq(matches.edition_id, edition.id)).orderBy(asc(matches.scheduledAt));
    if (rows.length === 0) return say((t) => t.empty.schedule);
    return say((t) => rows.map((match) =>
      `\`${match.id}\` · ${t.status(match.status)}${when(match.scheduledAt)}`).join('\n'));
  }

  async scheduleJoinLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.access.activeEdition(input.guild_id);
    const user = await this.access.linkedUser(input);
    if (!edition || !user) {
      return !user ? this.access.linkFirst() : say((t) => t.noEdition);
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
    const lobby = await joinQualifierLobbyMembership(this.access.dbPair(), {
      edition_id: edition.id,
      lobby_id: lobbyId,
      team_id,
    });
    await this.access.audit('qualifier_lobby.join', 'lobby', lobby.id, user.id, lobby, { edition_id: edition.id });
    return say((t) => t.qualifierJoined(String(lobby.name ?? lobby.id), lobby.id));
  }

  async scheduleSwitchLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.access.activeEdition(input.guild_id);
    const user = await this.access.linkedUser(input);
    if (!edition || !user) {
      return !user ? this.access.linkFirst() : say((t) => t.noEdition);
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
    const lobby = await switchQualifierLobbyMembership(this.access.dbPair(), {
      edition_id: edition.id,
      lobby_id: lobbyId,
      team_id,
      from_lobby_id: fromLobbyId,
    });
    await this.access.audit('qualifier_lobby.switch', 'lobby', lobby.id, user.id, lobby, {
      edition_id: edition.id,
      from_lobby_id: fromLobbyId,
    });
    return say((t) => t.qualifierSwitched(String(lobby.name ?? lobby.id), lobby.id));
  }

  async proposeLobby(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.access.activeEdition(input.guild_id);
    const user = await this.access.linkedUser(input);
    if (!edition || !user) return !user ? this.access.linkFirst() : say((t) => t.noEdition);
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

  async scheduleRequest(input: DiscordInteraction, options?: InteractionOption[]) {
    const edition = await this.access.activeEdition(input.guild_id);
    const user = await this.access.linkedUser(input);
    if (!edition || !user) return !user ? this.access.linkFirst() : say((t) => t.noEdition);
    const scheduleAt = String(option(options, 'schedule_at') ?? '');
    if (!scheduleAt) return required('schedule_at');
    if (Number.isNaN(new Date(scheduleAt).getTime())) return say((t) => t.invalidDate('schedule_at'));
    const matchOption = option(options, 'match_id');
    let nodeId: number | null = null;
    if (matchOption !== undefined) {
      const matchId = slashEntityId(matchOption);
      nodeId = matchId == null ? null : (await this.access.ownMatch(input.guild_id, matchId))?.bracket_node_id ?? null;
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

  async scheduleConfirm(input: DiscordInteraction, options?: InteractionOption[]) {
    const denied = await this.access.requirePermission(input, 'modifyLobbies');
    if (denied) return denied;
    const id = slashEntityId(option(options, 'id'));
    if (id == null) return required('id');
    const edition = await this.access.activeEdition(input.guild_id);
    const [request] = edition ? await this.db.select({ id: scheduleRequests.id }).from(scheduleRequests)
      .where(and(eq(scheduleRequests.id, id), eq(scheduleRequests.edition_id, edition.id))).limit(1) : [];
    if (!request) return say((t) => t.notFound.scheduleRequest);
    await this.actions.approveSchedule(id);
    return say((t) => t.scheduleConfirmed(id));
  }
}
