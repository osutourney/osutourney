import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { UpsertDayOverrideDto, UpsertWeeklyAvailabilityDto } from '@osutourney/contracts/features';
import { teamWorkspaces, players, userAvailabilities, type DbPair } from '@osutourney/database';
import { and, asc, eq, isNull } from 'drizzle-orm';
import {
  aggregateTeamCalendarCells,
  buildUserCalendarCells,
  dateOverridesMap,
  mergeSlots,
  mergeWeeklySlots,
  resolveIntlTimeZone,
  weeklyFromRecurrence,
  type TimedSlot,
  type WeeklyAvailabilitySlot,
} from '../availability-resolve.js';
import { asArray, asObject, type JsonObject } from '../team-sheet-fields.js';
import type { ProductLookups } from '../product-lookups.js';

/** When each player can play. */
export class Availability {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly lookups: ProductLookups,
  ) {}

  async upsertWeekly(input: UpsertWeeklyAvailabilityDto) {
    const weekly = mergeWeeklySlots(input.weekly as WeeklyAvailabilitySlot[]);
    const edition_id = input.edition_id ?? null;
    const rows = await this.getMine(input.user_id, edition_id);
    const existing = rows[0];
    if (existing) {
      const [updated] = await this.db.dbWrite.update(userAvailabilities).set({
        timezone: input.timezone ?? existing.timezone,
        recurrence: { ...asObject(existing.recurrence), weekly },
        edition_id,
        updatedAt: new Date(),
      }).where(eq(userAvailabilities.id, existing.id)).returning();
      await this.audit({
        action: 'availability.upsert_weekly',
        entityType: 'user_availability',
        entityId: String(existing.id),
        before: existing,
        after: updated,
      });
      return updated;
    }
    const startsAt = new Date('1970-01-01T00:00:00.000Z');
    const endsAt = new Date('9999-12-31T23:59:59.000Z');
    const [created] = await this.db.dbWrite.insert(userAvailabilities).values({
      edition_id,
      user_id: input.user_id,
      startsAt,
      endsAt,
      timezone: input.timezone ?? 'UTC',
      recurrence: { weekly },
    }).returning();
    if (!created) throw new Error('Availability could not be saved');
    await this.audit({
      action: 'availability.upsert_weekly',
      entityType: 'user_availability',
      entityId: String(created.id),
      after: created,
    });
    return created;
  }

  /** Global availability by default (`edition_id` null). */
  getMine(user_id: number, edition_id?: number | null) {
    if (edition_id == null) {
      return this.db.dbRead.select().from(userAvailabilities).where(and(
        eq(userAvailabilities.user_id, user_id),
        isNull(userAvailabilities.edition_id),
      )).orderBy(asc(userAvailabilities.startsAt));
    }
    return this.db.dbRead.select().from(userAvailabilities).where(and(
      eq(userAvailabilities.edition_id, edition_id),
      eq(userAvailabilities.user_id, user_id),
    )).orderBy(asc(userAvailabilities.startsAt));
  }

  async getGlobalOrLegacyMine(user_id: number) {
    const global = await this.getMine(user_id, null);
    if (global.length) return global;
    // Fallback: ETL attached legacy rows to the first edition before this fix.
    return this.db.dbRead.select().from(userAvailabilities)
      .where(eq(userAvailabilities.user_id, user_id))
      .orderBy(asc(userAvailabilities.startsAt));
  }

  /** Availability row, only if it belongs to `actorUserId`; never reveals other users' rows. */
  private async ownedAvailability(id: number, actorUserId: number) {
    const [row] = await this.db.dbRead.select().from(userAvailabilities)
      .where(eq(userAvailabilities.id, id)).limit(1);
    if (!row) throw DomainError.notFound('Availability not found');
    if (row.user_id !== actorUserId) throw DomainError.forbidden('Availability belongs to another user');
    return row;
  }

  private async updateOwnedRecurrence(
    id: number,
    actorUserId: number,
    action: string,
    change: (recurrence: JsonObject) => JsonObject,
  ) {
    const before = await this.ownedAvailability(id, actorUserId);
    const [updated] = await this.db.dbWrite.update(userAvailabilities).set({
      recurrence: change(asObject(before.recurrence)),
      updatedAt: new Date(),
    }).where(eq(userAvailabilities.id, id)).returning();
    await this.audit({
      action,
      entityType: 'user_availability',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  setDateOverrides(id: number, actorUserId: number, overrides: JsonObject) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.set_date_overrides', (recurrence) => ({
      ...recurrence,
      dateOverrides: overrides,
    }));
  }

  upsertDayOverride(id: number, actorUserId: number, input: UpsertDayOverrideDto) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.upsert_day_override', (recurrence) => ({
      ...recurrence,
      dateOverrides: { ...asObject(recurrence.dateOverrides), [input.date]: mergeSlots(input.slots as TimedSlot[]) },
    }));
  }

  deleteDayOverride(id: number, actorUserId: number, date: string) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.delete_day_override', (recurrence) => {
      const { [date]: _removed, ...dateOverrides } = asObject(recurrence.dateOverrides);
      return { ...recurrence, dateOverrides };
    });
  }

  async myCalendar(input: {
    user_id: number;
    from: string;
    to: string;
    viewTimezone?: string;
    edition_id?: number | null;
  }) {
    const rows = input.edition_id != null
      ? await this.getMine(input.user_id, input.edition_id)
      : await this.getGlobalOrLegacyMine(input.user_id);
    const primary = rows[0];
    const recurrence = asObject(primary?.recurrence);
    const timezone = primary?.timezone ?? 'UTC';
    const viewTimezone = resolveIntlTimeZone(input.viewTimezone ?? timezone);
    const cells = buildUserCalendarCells({
      from: input.from,
      to: input.to,
      viewTimezone,
      userTimezone: resolveIntlTimeZone(timezone),
      weekly: weeklyFromRecurrence(recurrence),
      overridesByDate: dateOverridesMap(recurrence.dateOverrides),
    });
    return {
      timezone,
      viewTimezone,
      from: input.from,
      to: input.to,
      cells,
    };
  }

  async teamCalendar(input: {
    team_id: number;
    from: string;
    to: string;
    viewTimezone?: string;
    teamSize?: number;
  }) {
    const team = await this.lookups.team(input.team_id);
    const playersOnTeam = await this.db.dbRead.select().from(players)
      .where(eq(players.team_id, input.team_id));
    const workspace = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, input.team_id)).limit(1).then((rows) => rows[0] ?? null);
    const settings = asObject(workspace?.settings);
    const memberUserIds = new Set<number>();
    for (const player of playersOnTeam) {
      if (player.user_id) memberUserIds.add(player.user_id);
    }
    for (const value of asArray(settings.members ?? settings.member_user_ids)) {
      const id = Number(value);
      if (Number.isFinite(id)) memberUserIds.add(id);
    }
    if (team.captain_id) memberUserIds.add(team.captain_id);

    const viewTimezone = resolveIntlTimeZone(input.viewTimezone ?? 'UTC');
    const teamSize = input.teamSize
      ?? (typeof settings.team_size === 'number' ? settings.team_size : 1);
    const memberCells = [];
    for (const userId of memberUserIds) {
      const rows = await this.getGlobalOrLegacyMine(userId);
      const primary = rows[0];
      const recurrence = asObject(primary?.recurrence);
      const cells = buildUserCalendarCells({
        from: input.from,
        to: input.to,
        viewTimezone,
        userTimezone: resolveIntlTimeZone(primary?.timezone ?? 'UTC'),
        weekly: weeklyFromRecurrence(recurrence),
        overridesByDate: dateOverridesMap(recurrence.dateOverrides),
      });
      const player = playersOnTeam.find((row) => row.user_id === userId);
      memberCells.push({
        user_id: userId,
        player_id: player?.id,
        name: String(userId),
        cells,
      });
    }
    const cells = aggregateTeamCalendarCells({ memberCells, teamSize });
    return {
      team_id: input.team_id,
      edition_id: team.edition_id,
      teamSize,
      rosterCount: memberCells.length,
      viewTimezone,
      from: input.from,
      to: input.to,
      mode: memberCells.length > teamSize ? 'option1' : 'option2',
      cells,
    };
  }
}
