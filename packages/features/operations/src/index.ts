import { parseUserId } from '@osutourney/contracts/ids';
import {
  type CreatePlatformMemberDto,
  type CreatePlatformRequestDto,
  type OpsDirectoryQuery,
  type OpsServersQuery,
  type OpsTournamentsQuery,
  type PlatformRole,
  type UpdatePlatformMemberDto,
} from '@osutourney/contracts/platform-features';
import {
  billingActions, editions, entitlements, isUniqueViolation, platformMembers, platformRequests, tournaments, users, type DbPair,
} from '@osutourney/database';
import { and, count, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { DomainError } from '@osutourney/domain-kit';

import type { TicketAuditPort } from './tickets.js';

export * from './tickets.js';

export type PlatformMember = { role: string; active: boolean };

export function requirePlatformRole(member: PlatformMember | undefined, roles: PlatformRole | PlatformRole[]) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!member?.active || !allowed.includes(member.role as PlatformRole)) {
    throw DomainError.forbidden('Platform role required');
  }
  return true;
}

/** Map billing_actions (+ optional entitlement) for the ops payments surface. Guild entitlement billing only. */
export function mapBillingPaymentRow(action: typeof billingActions.$inferSelect, entitlement?: typeof entitlements.$inferSelect | null) {
  return {
    id: action.id,
    provider: action.provider,
    type: action.type,
    status: action.status,
    amount: action.amount,
    currency: action.currency,
    providerActionId: action.providerActionId,
    processedAt: action.processedAt,
    createdAt: action.createdAt,
    entitlement: entitlement
      ? {
          id: entitlement.id,
          guild_id: entitlement.guild_id,
          plan: entitlement.plan,
          status: entitlement.status,
          paymentStatus: entitlement.paymentStatus,
          billingInterval: entitlement.billingInterval,
          expiresAt: entitlement.expiresAt,
        }
      : null,
  };
}

/** Pure plan filter for ops servers/guilds (`premium` = paid donor / legacy pro). */
export function matchesServerPlanFilter(plan: string, filter: OpsServersQuery['plan']): boolean {
  const normalized = plan.toLowerCase();
  if (filter === 'any') return true;
  if (filter === 'premium') return normalized === 'pro' || normalized === 'donor';
  return normalized === filter;
}

export function mapOpsServerRow(entitlement: typeof entitlements.$inferSelect) {
  return {
    guild_id: entitlement.guild_id ?? '',
    plan: entitlement.plan,
    status: entitlement.status,
    payment_status: entitlement.paymentStatus ?? null,
    ends_at: entitlement.expiresAt?.toISOString() ?? entitlement.graceUntil?.toISOString() ?? null,
  };
}

export function mapOpsTournamentRow(row: typeof tournaments.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    short_name: row.shortName,
    guild_id: row.guild_id,
    is_verified: row.verifiedAt != null,
  };
}

export function mapOpsDirectoryEdition(row: typeof editions.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    tournament_id: row.tournament_id,
    index: row.index,
  };
}

export function mapOpsDirectoryUser(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    discord_id: row.discordId,
    discord_name: row.username,
    discord_avatar: row.avatarUrl,
    osu_id: row.osuId,
    osu_name: (row.profile as { osuName?: string } | null)?.osuName ?? row.username,
    osu_avatar: row.avatarUrl,
  };
}

export class OperationsService {
  constructor(private readonly db: DbPair, private readonly audit: TicketAuditPort) {}

  private log(actor_id: number, action: string, entityType: string, row: { id: number }) {
    return this.audit({ actor_id, action, entityType, entityId: String(row.id), after: row });
  }

  async listMembers(query: Record<string, string> = {}) {
    const rows = await this.db.dbRead.select({
      member: platformMembers,
      username: users.username,
      discordId: users.discordId,
    }).from(platformMembers).leftJoin(users, eq(platformMembers.user_id, users.id));
    const mapped = rows.map(({ member, username, discordId }) => ({ ...member, username, discordId }));
    if (query.page == null || query.page === '') return mapped;
    const needle = (query.q ?? '').trim().toLowerCase();
    const filtered = mapped.filter((row) => {
      if (query.role && row.role !== query.role) return false;
      if (query.active === 'yes' && row.active === false) return false;
      if (query.active === 'no' && row.active !== false) return false;
      if (!needle) return true;
      return `${row.username ?? ''} ${row.discordId ?? ''} ${row.role} ${row.user_id}`.toLowerCase().includes(needle);
    });
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
    const pages = Math.max(1, Math.ceil(filtered.length / limit) || 1);
    const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), pages);
    return {
      items: filtered.slice((page - 1) * limit, page * limit),
      meta: {
        page,
        limit,
        total: filtered.length,
        pages,
        facets: { roles: [...new Set(mapped.map((row) => row.role))].sort() },
      },
    };
  }
  async createMember(input: CreatePlatformMemberDto, actor_id: number) {
    try {
      const [row] = await this.db.dbWrite.insert(platformMembers).values(input).returning();
      if (row) await this.log(actor_id, 'platform-member.create', 'platform_member', row);
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) throw DomainError.conflict('This user is already a platform member');
      throw error;
    }
  }
  async updateMember(id: number, input: UpdatePlatformMemberDto, actor_id: number) {
    if (input.active === false || (input.role && input.role !== 'owner')) await this.assertOtherOwner(id);
    const [row] = await this.db.dbWrite.update(platformMembers).set({ ...input, updatedAt: new Date() })
      .where(eq(platformMembers.id, id)).returning();
    if (!row) throw DomainError.notFound('Platform member not found');
    await this.log(actor_id, 'platform-member.update', 'platform_member', row);
    return row;
  }
  async deleteMember(id: number, actor_id: number) {
    await this.assertOtherOwner(id);
    const [row] = await this.db.dbWrite.delete(platformMembers).where(eq(platformMembers.id, id)).returning();
    if (!row) throw DomainError.notFound('Platform member not found');
    await this.log(actor_id, 'platform-member.delete', 'platform_member', row);
    return row;
  }

  /** Without an active owner nobody could manage the members again. */
  private async assertOtherOwner(id: number) {
    const [member] = await this.db.dbWrite.select().from(platformMembers).where(eq(platformMembers.id, id)).limit(1);
    if (!member) throw DomainError.notFound('Platform member not found');
    if (member.role !== 'owner' || !member.active) return;
    const [other] = await this.db.dbWrite.select({ id: platformMembers.id }).from(platformMembers).where(and(
      eq(platformMembers.role, 'owner'), eq(platformMembers.active, true), ne(platformMembers.id, id),
    )).limit(1);
    if (!other) throw DomainError.conflict('The platform needs at least one active owner');
  }

  async listRequests(query: Record<string, string> = {}) {
    const rows = await this.db.dbRead.select().from(platformRequests).orderBy(desc(platformRequests.createdAt));
    if (query.page == null || query.page === '') return rows;
    const needle = (query.q ?? '').trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (query.status && query.status !== 'all' && row.status !== query.status) return false;
      if (query.type && query.type !== 'all' && row.type !== query.type) return false;
      if (!needle) return true;
      return `${row.type} ${row.status} ${row.id} ${row.user_id}`.toLowerCase().includes(needle);
    });
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
    const pages = Math.max(1, Math.ceil(filtered.length / limit) || 1);
    const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), pages);
    return {
      items: filtered.slice((page - 1) * limit, page * limit),
      meta: {
        page,
        limit,
        total: filtered.length,
        pages,
        pending: rows.filter((row) => row.status === 'pending').length,
        facets: {
          statuses: [...new Set(rows.map((row) => row.status))],
          types: [...new Set(rows.map((row) => row.type))],
        },
      },
    };
  }
  async getRequest(id: number) {
    const [row] = await this.db.dbRead.select().from(platformRequests).where(eq(platformRequests.id, id)).limit(1);
    return row ?? null;
  }
  async createRequest(input: CreatePlatformRequestDto) {
    const [row] = await this.db.dbWrite.insert(platformRequests).values(input).returning();
    return row;
  }
  async updateRequest(id: number, payload: Record<string, unknown>) {
    const [row] = await this.db.dbWrite.update(platformRequests).set({ payload, updatedAt: new Date() })
      .where(eq(platformRequests.id, id)).returning();
    return row;
  }
  deleteRequest(id: number) { return this.db.dbWrite.delete(platformRequests).where(eq(platformRequests.id, id)).returning(); }
  async resolveRequest(id: number, status: 'approved' | 'rejected', reviewed_by: number, resolution: Record<string, unknown>) {
    const [row] = await this.db.dbWrite.update(platformRequests).set({
      status, reviewed_by, resolution, reviewedAt: new Date(), updatedAt: new Date(),
    }).where(and(eq(platformRequests.id, id), eq(platformRequests.status, 'pending'))).returning();
    if (!row) throw DomainError.conflict('This request does not exist or already has a decision');
    await this.log(reviewed_by, `platform-request.${status}`, 'platform_request', row);
    return row;
  }

  async listOverview() {
    const [
      [tournamentCount], [editionCount], [requestCount], [memberCount],
      [userCount], [entitlementCount], [activeEntitlementCount], [billingActionCount],
    ] = await Promise.all([
      this.db.dbRead.select({ value: count() }).from(tournaments),
      this.db.dbRead.select({ value: count() }).from(editions),
      this.db.dbRead.select({ value: count() }).from(platformRequests)
        .where(eq(platformRequests.status, 'pending')),
      this.db.dbRead.select({ value: count() }).from(platformMembers)
        .where(eq(platformMembers.active, true)),
      this.db.dbRead.select({ value: count() }).from(users),
      this.db.dbRead.select({ value: count() }).from(entitlements),
      this.db.dbRead.select({ value: count() }).from(entitlements)
        .where(inArray(entitlements.status, ['active', 'grace'])),
      this.db.dbRead.select({ value: count() }).from(billingActions),
    ]);
    return {
      tournaments: tournamentCount?.value ?? 0,
      editions: editionCount?.value ?? 0,
      openRequests: requestCount?.value ?? 0,
      activeMembers: memberCount?.value ?? 0,
      users: userCount?.value ?? 0,
      entitlements: entitlementCount?.value ?? 0,
      activeEntitlements: activeEntitlementCount?.value ?? 0,
      billingActions: billingActionCount?.value ?? 0,
      pending_requests: requestCount?.value ?? 0,
      premium_servers: activeEntitlementCount?.value ?? 0,
    };
  }

  async listUsersAdmin(query: Record<string, string> = {}) {
    if (query.page == null || query.page === '') {
      return this.db.dbRead.select().from(users).orderBy(desc(users.createdAt));
    }
    const filters = [];
    const needle = (query.q ?? '').trim();
    if (needle) {
      const pattern = `%${needle}%`;
      filters.push(or(
        ilike(users.username, pattern),
        ilike(users.discordId, pattern),
        ilike(users.osuId, pattern),
        sql`${users.id}::text ilike ${pattern}`,
      ));
    }
    if (query.osu === 'linked') filters.push(sql`(${users.osuId} is not null and ${users.osuId} <> '')`);
    if (query.osu === 'unlinked') filters.push(sql`(${users.osuId} is null or ${users.osuId} = '')`);
    const where = filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
    const requested = Math.max(Math.trunc(Number(query.page)) || 1, 1);
    const countQuery = this.db.dbRead.select({ value: count() }).from(users);
    const [totalRow] = where ? await countQuery.where(where) : await countQuery;
    const total = Number(totalRow?.value ?? 0);
    const pages = Math.max(1, Math.ceil(total / limit) || 1);
    const page = Math.min(requested, pages);
    const listQuery = this.db.dbRead.select().from(users);
    const items = where
      ? await listQuery.where(where).orderBy(desc(users.createdAt)).limit(limit).offset((page - 1) * limit)
      : await listQuery.orderBy(desc(users.createdAt)).limit(limit).offset((page - 1) * limit);
    return { items, meta: { page, limit, total, pages } };
  }

  /** Ops "payments" = guild entitlement billing_actions (no separate payments API). */
  async listPayments(query: Record<string, string> = {}) {
    const rows = await this.db.dbRead.select({
      action: billingActions,
      entitlement: entitlements,
    }).from(billingActions)
      .leftJoin(entitlements, eq(billingActions.entitlement_id, entitlements.id))
      .orderBy(desc(billingActions.createdAt));
    const mapped = rows.map(({ action, entitlement }) => mapBillingPaymentRow(action, entitlement));
    if (query.page == null || query.page === '') return mapped;
    const needle = (query.q ?? '').trim().toLowerCase();
    const filtered = mapped.filter((row) => {
      if (query.status && query.status !== 'all' && String(row.status ?? '') !== query.status) return false;
      if (!needle) return true;
      return `${row.provider ?? ''} ${row.type ?? ''} ${row.status ?? ''} ${row.id}`.toLowerCase().includes(needle);
    });
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
    const pages = Math.max(1, Math.ceil(filtered.length / limit) || 1);
    const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), pages);
    return {
      items: filtered.slice((page - 1) * limit, page * limit),
      meta: {
        page,
        limit,
        total: filtered.length,
        pages,
        facets: { statuses: [...new Set(mapped.map((row) => String(row.status ?? '')).filter(Boolean))] },
      },
    };
  }

  /** Unified search across tournaments, editions, and users. */
  async listDirectory(query: OpsDirectoryQuery) {
    const q = query.q.trim();
    const limit = query.limit;
    const pageOf = (value: number | undefined) => (value ? Math.max(value, 1) : 0);
    const tournamentPage = pageOf(query.tpage ?? query.page);
    const editionPage = pageOf(query.epage ?? query.page);
    const userPage = pageOf(query.upage ?? query.page);
    const offsetOf = (page: number) => (page ? (page - 1) * limit : 0);
    const pattern = q ? `%${q}%` : null;

    const tournamentWhere = pattern
      ? or(ilike(tournaments.name, pattern), ilike(tournaments.shortName, pattern), ilike(tournaments.guild_id, pattern))
      : undefined;
    const editionWhere = pattern ? ilike(editions.name, pattern) : undefined;
    const userWhere = pattern
      ? or(ilike(users.username, pattern), ilike(users.discordId, pattern), ilike(users.osuId, pattern))
      : undefined;

    const [tournamentRows, editionRows, userRows, tournamentTotal, editionTotal, userTotal] = await Promise.all([
      tournamentWhere
        ? this.db.dbRead.select().from(tournaments).where(tournamentWhere).orderBy(desc(tournaments.createdAt)).limit(limit).offset(offsetOf(tournamentPage))
        : this.db.dbRead.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(limit).offset(offsetOf(tournamentPage)),
      editionWhere
        ? this.db.dbRead.select().from(editions).where(editionWhere).orderBy(desc(editions.createdAt)).limit(limit).offset(offsetOf(editionPage))
        : this.db.dbRead.select().from(editions).orderBy(desc(editions.createdAt)).limit(limit).offset(offsetOf(editionPage)),
      userWhere
        ? this.db.dbRead.select().from(users).where(userWhere).orderBy(desc(users.createdAt)).limit(limit).offset(offsetOf(userPage))
        : this.db.dbRead.select().from(users).orderBy(desc(users.createdAt)).limit(limit).offset(offsetOf(userPage)),
      tournamentWhere
        ? this.db.dbRead.select({ value: count() }).from(tournaments).where(tournamentWhere)
        : this.db.dbRead.select({ value: count() }).from(tournaments),
      editionWhere
        ? this.db.dbRead.select({ value: count() }).from(editions).where(editionWhere)
        : this.db.dbRead.select({ value: count() }).from(editions),
      userWhere
        ? this.db.dbRead.select({ value: count() }).from(users).where(userWhere)
        : this.db.dbRead.select({ value: count() }).from(users),
    ]);

    const payload = {
      tournaments: tournamentRows.map(mapOpsTournamentRow),
      editions: editionRows.map(mapOpsDirectoryEdition),
      users: userRows.map(mapOpsDirectoryUser),
    };
    if (!query.page && !query.tpage && !query.epage && !query.upage) return payload;
    const meta = (page: number, total: number) => ({
      page: page || 1,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit) || 1),
    });
    return {
      ...payload,
      meta: {
        tournaments: meta(tournamentPage, Number(tournamentTotal[0]?.value ?? 0)),
        editions: meta(editionPage, Number(editionTotal[0]?.value ?? 0)),
        users: meta(userPage, Number(userTotal[0]?.value ?? 0)),
      },
    };
  }

  /** Guild entitlement directory (manager `/platform/servers`). */
  async listServers(query: OpsServersQuery) {
    const q = query.q.trim();
    const filters = [sql`${entitlements.guild_id} is not null`];
    if (q) filters.push(ilike(entitlements.guild_id, `%${q}%`));
    const rows = await this.db.dbRead.select().from(entitlements)
      .where(and(...filters))
      .orderBy(desc(entitlements.updatedAt));

    const matched = rows
      .filter((row) => matchesServerPlanFilter(row.plan, query.plan))
      .filter((row) => !query.status || query.status === 'all' || String(row.status ?? '') === query.status);
    const page = query.page;
    const offset = page ? (Math.max(page, 1) - 1) * query.limit : query.offset;
    const items = matched.slice(offset, offset + query.limit).map(mapOpsServerRow);
    if (!page) return items;
    const pages = Math.max(1, Math.ceil(matched.length / query.limit) || 1);
    return {
      items,
      meta: {
        page: Math.min(page, pages),
        limit: query.limit,
        total: matched.length,
        pages,
        facets: { statuses: [...new Set(rows.filter((row) => matchesServerPlanFilter(row.plan, query.plan)).map((row) => String(row.status ?? '')).filter(Boolean))] },
      },
    };
  }

  /** Tournament directory for ops admin. */
  async listTournamentsAdmin(query: OpsTournamentsQuery) {
    const q = query.q.trim();
    const filters = [];
    if (query.id) filters.push(sql`${tournaments.id}::text = ${query.id}`);
    if (q) filters.push(or(ilike(tournaments.name, `%${q}%`), ilike(tournaments.shortName, `%${q}%`), ilike(tournaments.guild_id, `%${q}%`)));
    const where = filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
    const page = query.page;
    const limit = query.id && !page ? 1 : query.limit;
    const offset = page ? (Math.max(page, 1) - 1) * limit : query.offset;
    const countQuery = this.db.dbRead.select({ value: count() }).from(tournaments);
    const [totalRow] = where ? await countQuery.where(where) : await countQuery;
    const listQuery = this.db.dbRead.select().from(tournaments);
    const rows = where
      ? await listQuery.where(where).orderBy(desc(tournaments.createdAt)).limit(limit).offset(offset)
      : await listQuery.orderBy(desc(tournaments.createdAt)).limit(limit).offset(offset);
    const verified = (row: { is_verified?: boolean }) => {
      if (query.verified === 'yes') return row.is_verified === true;
      if (query.verified === 'no') return row.is_verified !== true;
      return true;
    };
    if (query.verified && page) {
      const all = where
        ? await this.db.dbRead.select().from(tournaments).where(where).orderBy(desc(tournaments.createdAt))
        : await this.db.dbRead.select().from(tournaments).orderBy(desc(tournaments.createdAt));
      const matched = all.map(mapOpsTournamentRow).filter(verified);
      const pages = Math.max(1, Math.ceil(matched.length / limit) || 1);
      const safePage = Math.min(page, pages);
      return {
        items: matched.slice((safePage - 1) * limit, safePage * limit),
        meta: { page: safePage, limit, total: matched.length, pages },
      };
    }
    const mapped = rows.map(mapOpsTournamentRow).filter(verified);
    if (!page) return mapped;
    const total = Number(totalRow?.value ?? 0);
    const pages = Math.max(1, Math.ceil(total / limit) || 1);
    return { items: mapped, meta: { page: Math.min(page, pages), limit, total, pages } };
  }

  async getMember(user_id: string | number) {
    const uid = parseUserId(user_id);
    if (uid == null) return undefined;
    const [member] = await this.db.dbRead.select().from(platformMembers)
      .where(and(eq(platformMembers.user_id, uid), eq(platformMembers.active, true))).limit(1);
    return member;
  }
}
export * from './infrastructure/platform-reads.js';
export { hasOperationsActivity } from './infrastructure/user-activity.js';
