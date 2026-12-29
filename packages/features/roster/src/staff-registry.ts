import { usersById } from './sources.js';
import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import type { CreateStaffMemberDto, UpdateStaffMemberDto } from '@osutourney/contracts';
import { staffMembers, type DbPair } from '@osutourney/database';
import { and, asc, eq, sql } from 'drizzle-orm';
import { StaffCapability, StaffRole, staffHasCapability } from './staff-capabilities.js';
import { asJson, RosterError, type StaffActorOptions } from './roster-support.js';

/** Staff of an edition and who may change whom. */
export class StaffRegistry {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly sources: RosterSources,
  ) {}

  async createStaffMember(input: CreateStaffMemberDto, actor_user_id?: number, options: StaffActorOptions = {}) {
    if (actor_user_id != null) {
      const actor = await this.staffActor(input.edition_id, actor_user_id, options);
      if (this.isManageAllStaff(input) && !actor.isHost) {
        throw new RosterError('Only host can grant host or co-host', 'FORBIDDEN');
      }
    }
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, input.edition_id), eq(staffMembers.user_id, input.user_id))).limit(1);
    if (existing) throw new RosterError('Staff member already exists', 'DUPLICATE');
    const { active, ...rest } = input;
    const [created] = await this.db.dbWrite.insert(staffMembers).values({
      ...rest,
      ...(active !== undefined ? { active } : {}),
    }).returning();
    if (!created) throw new RosterError('Staff member could not be created');
    await this.audit({ action: 'staff.create', entityType: 'staff_member', entityId: String(created.id), after: created });
    return created;
  }

  /** Player/self apply: inactive until a host approves. Honors staff registration window when set. */
  async applyStaffMember(edition_id: number, user_id: number, roles: string[]) {
    await this.assertStaffRegistrationOpen(edition_id);
    const cleaned = roles.map(String).filter(Boolean);
    if (cleaned.length === 0) throw new RosterError('At least one role is required', 'INVALID');
    // Approving an application must never hand over the edition.
    const known = new Set<string>(Object.values(StaffRole));
    if (cleaned.some((role) => !known.has(role))) throw new RosterError('Unknown role', 'INVALID');
    if (this.isManageAllRoles(cleaned)) throw new RosterError('Cannot apply for host or co-host', 'FORBIDDEN');
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id))).limit(1);
    if (existing?.active) throw new RosterError('Already staff on this edition', 'DUPLICATE');
    if (existing && !existing.active) {
      const [updated] = await this.db.dbWrite.update(staffMembers).set({
        roles: cleaned,
        permissions: [],
        updatedAt: new Date(),
      }).where(eq(staffMembers.id, existing.id)).returning();
      await this.audit({
        action: 'staff.apply', entityType: 'staff_member', entityId: String(existing.id), before: existing, after: updated,
      });
      return updated;
    }
    return this.createStaffMember({
      edition_id,
      user_id,
      roles: cleaned,
      permissions: [],
      regionCodes: [],
      active: false,
    });
  }

  async deleteStaffMember(id: number) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) return false;
    await this.db.dbWrite.delete(staffMembers).where(eq(staffMembers.id, id));
    await this.audit({ action: 'staff.delete', entityType: 'staff_member', entityId: String(id), before });
    return true;
  }

  async setStaffStatus(id: number, active: boolean, actor_user_id?: number, options: StaffActorOptions = {}) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (actor_user_id != null) await this.assertCanMutateStaff(actor_user_id, before, { nextActive: active, ...options });
    if (before.active === active) return before;
    const [updated] = await this.keepingAHost(before, { active }, (db) => db.update(staffMembers)
      .set({ active, updatedAt: new Date() }).where(eq(staffMembers.id, id)).returning());
    await this.audit({ action: 'staff.status', entityType: 'staff_member', entityId: String(id), before, after: updated });
    return updated;
  }

  async updateStaffMember(
    id: number, input: UpdateStaffMemberDto, actor_user_id?: number, options: StaffActorOptions = {},
  ) {
    const [before] = await this.db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
    if (!before) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (actor_user_id != null) {
      await this.assertCanMutateStaff(actor_user_id, before, {
        nextRoles: input.roles,
        nextPermissions: input.permissions,
        nextActive: input.active,
        ...options,
      });
    }
    const [updated] = await this.keepingAHost(before, input, (db) => db.update(staffMembers).set({
      ...(input.roles !== undefined ? { roles: input.roles } : {}),
      ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
      ...(input.scopeType !== undefined ? { scopeType: input.scopeType } : {}),
      ...(input.regionCodes !== undefined ? { regionCodes: input.regionCodes } : {}),
      ...(input.division_id !== undefined ? { division_id: input.division_id } : {}),
      ...(input.hostGuildId !== undefined ? { hostGuildId: input.hostGuildId } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      updatedAt: new Date(),
    }).where(eq(staffMembers.id, id)).returning());
    await this.audit({ action: 'staff.update', entityType: 'staff_member', entityId: String(id), before, after: updated });
    return updated;
  }

  /** Adds, changes or removes the staff row of a user, with the same limits as editing it. */
  async setStaffByUser(
    edition_id: number,
    user_id: number,
    input: { roles?: string[]; active: boolean },
    actor_user_id: number,
    options: StaffActorOptions = {},
  ) {
    const known = new Set<string>(Object.values(StaffRole));
    const unknown = input.roles?.find((role) => !known.has(role));
    if (unknown) throw new RosterError(`Unknown role: ${unknown}`, 'INVALID');
    const [existing] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id))).limit(1);
    if (existing) return this.updateStaffMember(existing.id, input, actor_user_id, options);
    if (!input.active) throw new RosterError('Staff member not found', 'NOT_FOUND');
    if (this.isManageAllRoles(input.roles ?? [])) {
      throw new RosterError('Hosts and co-hosts are added on the website', 'FORBIDDEN');
    }
    return this.createStaffMember({
      edition_id, user_id, roles: input.roles ?? [], permissions: [], regionCodes: [], active: true,
    });
  }

  private staffRolesOf(row: { roles?: unknown }): string[] {
    return (Array.isArray(row.roles) ? row.roles : []).map(String);
  }

  private isHostRoles(roles: readonly string[]) {
    return roles.includes(StaffRole.Host);
  }

  private isManageAllRoles(roles: readonly string[]) {
    return roles.includes(StaffRole.Host) || roles.includes(StaffRole.CoHost);
  }

  /** Full control of the edition, from the roles or from an explicit permission. */
  private isManageAllStaff(row: { roles?: unknown; permissions?: unknown }) {
    return this.isManageAllRoles(this.staffRolesOf(row))
      || (Array.isArray(row.permissions) && row.permissions.includes(StaffCapability.ManageAll));
  }

  /** Who is changing the staff: hosts decide about hosts and co-hosts, co-hosts about the rest. */
  private async staffActor(edition_id: number, actor_user_id: number, options: StaffActorOptions) {
    const [actor] = await this.db.dbRead.select().from(staffMembers).where(and(
      eq(staffMembers.edition_id, edition_id),
      eq(staffMembers.user_id, actor_user_id),
      eq(staffMembers.active, true),
    )).limit(1);
    if (actor && this.isManageAllStaff(actor)) return { isHost: this.isHostRoles(this.staffRolesOf(actor)) };
    if (options.guarded) return { isHost: true };
    throw actor
      ? new RosterError('Missing manageAll', 'FORBIDDEN')
      : new RosterError('Not staff in this edition', 'FORBIDDEN');
  }

  private async assertStaffRegistrationOpen(edition_id: number) {
    const edition = await this.sources.edition(edition_id);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    const schedule = asJson(asJson(edition.settings).scheduleOptions);
    const startsAt = typeof schedule.staffRegistrationStartsAt === 'string'
      ? Date.parse(schedule.staffRegistrationStartsAt)
      : NaN;
    const endsAt = typeof schedule.staffRegistrationEndsAt === 'string'
      ? Date.parse(schedule.staffRegistrationEndsAt)
      : NaN;
    const now = Date.now();
    if (Number.isFinite(startsAt) && now < startsAt) {
      throw new RosterError('Staff registration has not opened', 'REGISTRATIONS_CLOSED');
    }
    if (Number.isFinite(endsAt) && now > endsAt) {
      throw new RosterError('Staff registration is closed', 'REGISTRATIONS_CLOSED');
    }
  }

  private async assertCanMutateStaff(
    actor_user_id: number,
    target: typeof staffMembers.$inferSelect,
    options: { nextRoles?: string[]; nextPermissions?: string[]; nextActive?: boolean } & StaffActorOptions = {},
  ) {
    if (target.user_id === actor_user_id) {
      throw new RosterError('Cannot edit your own staff membership', 'FORBIDDEN');
    }
    const actor = await this.staffActor(target.edition_id, actor_user_id, options);
    const targetRoles = this.staffRolesOf(target);
    const nextRoles = options.nextRoles ?? targetRoles;
    if (this.isManageAllStaff(target) && !actor.isHost) {
      throw new RosterError('Only host can edit host or co-host', 'FORBIDDEN');
    }
    const next = { roles: nextRoles, permissions: options.nextPermissions ?? target.permissions };
    if (this.isManageAllStaff(next) && !actor.isHost) {
      throw new RosterError('Only host can grant host or co-host', 'FORBIDDEN');
    }
  }

  private removesHost(target: typeof staffMembers.$inferSelect, next: { roles?: string[]; active?: boolean }) {
    const roles = this.staffRolesOf(target);
    if (!this.isHostRoles(roles) || !target.active) return false;
    return next.active === false || !this.isHostRoles(next.roles ?? roles);
  }

  /**
   * Writes a staff change without leaving the edition without a host. Two hosts removing each other
   * at once would both pass a check made before writing, so it is counted under a lock.
   */
  private async keepingAHost<T>(
    target: typeof staffMembers.$inferSelect,
    next: { roles?: string[]; active?: boolean },
    write: (db: DbPair['dbWrite']) => Promise<T>,
  ): Promise<T> {
    if (!this.removesHost(target, next)) return write(this.db.dbWrite);
    return this.db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('edition-hosts'), ${target.edition_id}::int)`);
      const rows = await tx.select({ id: staffMembers.id, roles: staffMembers.roles })
        .from(staffMembers)
        .where(and(eq(staffMembers.edition_id, target.edition_id), eq(staffMembers.active, true)));
      if (!rows.some((row) => row.id !== target.id && this.isHostRoles(this.staffRolesOf(row)))) {
        throw new RosterError('Cannot remove the last host', 'FORBIDDEN');
      }
      return write(tx as unknown as DbPair['dbWrite']);
    });
  }

  async listStaff(edition_id: number) {
    const members = await this.db.dbRead
      .select({
        id: staffMembers.id,
        edition_id: staffMembers.edition_id,
        user_id: staffMembers.user_id,
        roles: staffMembers.roles,
        permissions: staffMembers.permissions,
        scopeType: staffMembers.scopeType,
        regionCodes: staffMembers.regionCodes,
        division_id: staffMembers.division_id,
        hostGuildId: staffMembers.hostGuildId,
        active: staffMembers.active,
        createdAt: staffMembers.createdAt,
        updatedAt: staffMembers.updatedAt,
      })
      .from(staffMembers)
      .where(eq(staffMembers.edition_id, edition_id))
      .orderBy(asc(staffMembers.createdAt));
    const people = await usersById(this.sources, members.map((member) => member.user_id));
    const rows = members.flatMap((member) => {
      const user = people.get(member.user_id);
      return user ? [{
        ...member,
        username: user.username,
        discordId: user.discordId,
        osuId: user.osuId,
        avatarUrl: user.avatarUrl,
        countryCode: user.countryCode,
        profile: user.profile,
      }] : [];
    });

    return rows.map((row) => {
      const profile =
        row.profile !== null && typeof row.profile === 'object' && !Array.isArray(row.profile)
          ? (row.profile as Record<string, unknown>)
          : {};
      const discord =
        profile.discordIdentity !== null
        && typeof profile.discordIdentity === 'object'
        && !Array.isArray(profile.discordIdentity)
          ? (profile.discordIdentity as Record<string, unknown>)
          : {};
      const osu =
        profile.osuIdentity !== null
        && typeof profile.osuIdentity === 'object'
        && !Array.isArray(profile.osuIdentity)
          ? (profile.osuIdentity as Record<string, unknown>)
          : {};
      const { profile: _profile, ...rest } = row;
      return {
        ...rest,
        discordUsername:
          typeof discord.username === 'string' && discord.username.trim()
            ? discord.username.trim()
            : row.discordId ? row.username : null,
        discordAvatarUrl: typeof discord.avatarUrl === 'string' ? discord.avatarUrl : null,
        osuUsername: typeof osu.username === 'string' && osu.username.trim()
          ? osu.username.trim()
          : null,
        osuAvatarUrl: typeof osu.avatarUrl === 'string' ? osu.avatarUrl : null,
      };
    });
  }

  async hasManageAll(edition_id: number, user_id: number): Promise<boolean> {
    const [staff] = await this.db.dbRead.select().from(staffMembers)
      .where(and(eq(staffMembers.edition_id, edition_id), eq(staffMembers.user_id, user_id), eq(staffMembers.active, true))).limit(1);
    if (!staff) return false;
    const roles = (Array.isArray(staff.roles) ? staff.roles : []).filter(
      (r): r is StaffRole => typeof r === 'string' && (Object.values(StaffRole) as string[]).includes(r),
    );
    return staffHasCapability(roles, StaffCapability.ManageAll);
  }
}
