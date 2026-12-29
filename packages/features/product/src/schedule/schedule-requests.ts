import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { CreateScheduleRequestDto } from '@osutourney/contracts/features';
import { divisions, phases, scheduleRequests, teams, players, rounds, type DbPair } from '@osutourney/database';
import { and, asc, eq, or } from 'drizzle-orm';
import { asObject, type JsonObject } from '../team-sheet-fields.js';
import { proposalNode, resolveProposalNode } from '../match-proposal.js';
import {
  isQualifierRound,
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
} from '../qualifier-lobby-membership.js';
import { applyScheduleRequest, requiredId, optionalDate } from '../product-support.js';
import type { ProductLookups } from '../product-lookups.js';

/** Time changes and qualifier lobbies that players ask for. */
export class ScheduleRequests {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly lookups: ProductLookups,
  ) {}

  /** Always on behalf of a team: the one named (the caller checks who may), else the player's. */
  async createScheduleRequest(input: CreateScheduleRequestDto) {
    const { kind, ...values } = input;
    const team_id = values.team_id != null
      ? await this.editionTeamId(values.edition_id, values.team_id)
      : await resolveEditionTeamForUser(this.db.dbRead, values.edition_id, values.requested_by);
    const payload = asObject(values.payload);
    const scheduledAt = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    if (kind === 'qualifier_propose_lobby') {
      if (!scheduledAt) throw DomainError.invalid('schedule_at is required');
      payload.round_id = await this.proposalRoundId(values.edition_id, payload.round_id);
    }
    if (kind === 'bracket_propose_time') {
      if (!scheduledAt) throw DomainError.invalid('schedule_at is required');
      const nodeId = payload.bracket_node_id == null ? null : requiredId(payload, 'bracket_node_id');
      payload.bracket_node_id = (await resolveProposalNode(this.db.dbRead, values.edition_id, team_id, nodeId)).id;
    }
    const [created] = await this.db.dbWrite.insert(scheduleRequests).values({
      ...values,
      team_id,
      payload,
      requestedAt: values.requestedAt ?? new Date(),
      type: kind,
      // Match-time proposals wait for the opposing captain before staff.
      status: 'pending',
    }).returning();
    if (!created) throw new Error('Schedule request could not be created');
    await this.audit({ action: 'schedule_request.create', entityType: 'schedule_request', entityId: String(created.id), after: created });
    return created;
  }

  private async editionTeamId(edition_id: number, team_id: number): Promise<number> {
    const team = await this.lookups.team(team_id);
    if (team.edition_id !== edition_id) throw DomainError.invalid('Team is not part of this edition');
    return team.id;
  }

  /** The named qualifier round, or the only one the edition has. */
  private async proposalRoundId(edition_id: number, named: unknown): Promise<number> {
    const rows = await this.db.dbRead.select({ id: rounds.id, name: rounds.name, settings: rounds.settings })
      .from(rounds)
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .where(or(eq(divisions.edition_id, edition_id), eq(phases.edition_id, edition_id)));
    const qualifiers = rows.filter(isQualifierRound);
    if (named == null && qualifiers.length !== 1) throw DomainError.invalid('round_id is required');
    const round = named == null ? qualifiers[0] : qualifiers.find((row) => row.id === Number(named));
    if (!round) throw DomainError.notFound('Qualifier round not found in this edition');
    return round.id;
  }

  /** Free self-serve join to an open qualifier lobby (no staff approval). */
  async joinQualifierLobbyDirect(input: {
    edition_id: number;
    lobby_id: number;
    user_id: number;
    team_id?: number | null;
  }) {
    const team_id = await resolveEditionTeamForUser(
      this.db.dbRead,
      input.edition_id,
      input.user_id,
      input.team_id,
    );
    const lobby = await joinQualifierLobbyMembership(this.db, {
      edition_id: input.edition_id,
      lobby_id: input.lobby_id,
      team_id,
    });
    await this.audit({
      action: 'qualifier_lobby.join',
      entityType: 'lobby',
      entityId: String(lobby.id),
      after: { edition_id: input.edition_id, team_id, lobby_id: lobby.id },
    });
    return lobby;
  }

  /** Free self-serve move between qualifier lobbies (no staff approval). */
  async switchQualifierLobbyDirect(input: {
    edition_id: number;
    lobby_id: number;
    user_id: number;
    team_id?: number | null;
    from_lobby_id?: number | null;
  }) {
    const team_id = await resolveEditionTeamForUser(
      this.db.dbRead,
      input.edition_id,
      input.user_id,
      input.team_id,
    );
    const lobby = await switchQualifierLobbyMembership(this.db, {
      edition_id: input.edition_id,
      lobby_id: input.lobby_id,
      team_id,
      from_lobby_id: input.from_lobby_id,
    });
    await this.audit({
      action: 'qualifier_lobby.switch',
      entityType: 'lobby',
      entityId: String(lobby.id),
      after: {
        edition_id: input.edition_id,
        team_id,
        lobby_id: lobby.id,
        from_lobby_id: input.from_lobby_id ?? null,
      },
    });
    return lobby;
  }

  listScheduleRequests(edition_id: number) {
    return this.db.dbRead.select().from(scheduleRequests)
      .where(eq(scheduleRequests.edition_id, edition_id)).orderBy(asc(scheduleRequests.createdAt));
  }

  /**
   * Requests a player may see: their own (or their teams') plus match-time proposals of the
   * edition, which opposing captains must be able to find to accept. Non-participants see none.
   */
  async listScheduleRequestsForUser(edition_id: number, user_id: number) {
    const [player] = await this.db.dbRead.select({ team_id: players.team_id }).from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    if (!player) return [];
    const rows = await this.listScheduleRequests(edition_id);
    return rows.filter((row) =>
      Number(row.requested_by) === user_id
      || (player.team_id != null && Number(row.team_id) === Number(player.team_id))
      || row.type === 'bracket_propose_time');
  }

  /**
   * Opposing captain accepts a pending match-time proposal.
   * Qualifier kinds do not require peer accept — staff can approve from `pending`.
   */
  async peerAcceptScheduleRequest(id: number, acceptedBy: number, note?: string) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.status !== 'pending') throw DomainError.invalid('Schedule request is not awaiting peer acceptance');
    if (before.type !== 'bracket_propose_time') {
      throw DomainError.invalid('Only match-time proposals require captain agreement');
    }
    if (Number(before.requested_by) === Number(acceptedBy)) {
      throw DomainError.invalid('Requester cannot peer-accept their own proposal');
    }
    const captained = await this.db.dbRead.select({ id: teams.id }).from(teams)
      .where(and(eq(teams.edition_id, before.edition_id), eq(teams.captain_id, acceptedBy)));
    const { teamIds } = await proposalNode(
      this.db.dbRead, before.edition_id, requiredId(asObject(before.payload), 'bracket_node_id'),
    );
    if (!captained.some((team) => team.id !== before.team_id && teamIds.includes(team.id))) {
      throw DomainError.forbidden('Only the captain of the other team can accept a proposal');
    }
    const resolution = {
      ...asObject(before.resolution),
      peer_accepted_by: acceptedBy,
      ...(note ? { peer_note: note } : {}),
      peer_accepted_at: new Date().toISOString(),
    };
    const [updated] = await this.db.dbWrite.update(scheduleRequests)
      .set({ status: 'peer_accepted', resolution, updatedAt: new Date() })
      .where(and(eq(scheduleRequests.id, id), eq(scheduleRequests.status, before.status))).returning();
    if (!updated) throw DomainError.conflict('Schedule request was just resolved');
    await this.audit({
      action: 'schedule_request.peer_accept',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  async approveScheduleRequest(id: number, resolution: JsonObject) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.type === 'bracket_propose_time' && before.status !== 'peer_accepted') {
      throw DomainError.invalid('Match-time proposals need captain agreement before staff approval');
    }
    if (before.status !== 'pending' && before.status !== 'peer_accepted') {
      throw DomainError.invalid('Schedule request cannot be approved in its current status');
    }
    const payload = { ...asObject(before.payload), ...resolution };
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      // A double click or a second staff member must not apply it twice.
      const [current] = await tx.select({ status: scheduleRequests.status }).from(scheduleRequests)
        .where(eq(scheduleRequests.id, id)).for('update').limit(1);
      if (current?.status !== before.status) throw DomainError.conflict('Schedule request was just resolved');
      await applyScheduleRequest(tx, before.type, before, payload);
      return tx.update(scheduleRequests).set({
        status: 'approved', resolution: { ...asObject(before.resolution), ...resolution }, updatedAt: new Date(),
      }).where(eq(scheduleRequests.id, id)).returning();
    });
    await this.audit({
      action: 'schedule_request.approve',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  async rejectScheduleRequest(id: number, resolution: JsonObject) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.status === 'approved' || before.status === 'rejected') {
      throw DomainError.invalid('Schedule request is already resolved');
    }
    const [updated] = await this.db.dbWrite.update(scheduleRequests)
      .set({
        status: 'rejected',
        resolution: { ...asObject(before.resolution), ...resolution },
        updatedAt: new Date(),
      })
      .where(and(eq(scheduleRequests.id, id), eq(scheduleRequests.status, before.status))).returning();
    if (!updated) throw DomainError.conflict('Schedule request was just resolved');
    await this.audit({
      action: 'schedule_request.reject',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }
}
