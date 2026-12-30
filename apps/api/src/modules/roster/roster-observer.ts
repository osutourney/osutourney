import { Inject, Injectable } from '@nestjs/common';
import { recordOutboxEvent } from '@osutourney/audit';
import type { RosterEffect } from '@osutourney/contracts/outbox';
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import { DB_WRITE } from '../data.module.js';

const log = createLogger('api:roster-observer');

/** A row as the roster service returns it after writing a staff member. */
export type StaffRow = { edition_id?: number; user_id?: number; roles?: string[]; active?: boolean } | null | undefined;

/**
 * What follows a change in a roster. Controllers say what happened; this records it and the
 * worker decides what it triggers.
 */
@Injectable()
export class RosterObserver {
  constructor(@Inject(DB_WRITE) private readonly dbWrite: Database) {}

  playerRegistered(editionId: number, userId: number) {
    return this.record('edition', editionId, { type: 'roster.player_registered', payload: { editionId, userId } });
  }

  teamJoined(teamId: number, userId: number) {
    return this.record('team', teamId, { type: 'roster.team_joined', payload: { teamId, userId } });
  }

  teamCreated(teamId: number, captainId: number | null | undefined) {
    return this.record('team', teamId, {
      type: 'roster.team_created', payload: { teamId, captainId: captainId ?? null },
    });
  }

  teamRenamed(teamId: number, name: string) {
    return this.record('team', teamId, { type: 'roster.team_renamed', payload: { teamId, name } });
  }

  /** With what the team had: by the time the worker acts, it is gone. */
  teamDeleted(teamId: number, before: { settings?: unknown; edition_id?: number | null }) {
    return this.record('team', teamId, {
      type: 'roster.team_deleted',
      payload: { teamId, editionId: before.edition_id ?? null, settings: before.settings },
    });
  }

  teamsDrafted(editionId: number, teamIds: number[]) {
    return this.record('edition', editionId, { type: 'roster.teams_drafted', payload: { teamIds } });
  }

  /** `assign` defaults to the row being active. */
  async staffChanged(row: StaffRow, assign = row?.active !== false) {
    if (row?.edition_id == null || row.user_id == null) return;
    const editionId = Number(row.edition_id);
    await this.record('edition', editionId, {
      type: 'roster.staff_changed',
      payload: {
        editionId,
        userId: Number(row.user_id),
        roles: Array.isArray(row.roles) ? row.roles.map(String) : [],
        assign,
      },
    });
  }

  /** The change is already saved: failing to record what follows must not fail the request. */
  private async record(aggregateType: string, aggregateId: number, event: RosterEffect) {
    try {
      await recordOutboxEvent(this.dbWrite, { aggregateType, aggregateId: String(aggregateId), ...event });
    } catch (error) {
      log.warn('roster effect not recorded', { type: event.type, aggregateId, error: String(error) });
    }
  }
}
