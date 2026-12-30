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
import { DomainError } from '@osutourney/domain-kit';

import type {
  ActionRow, EditionRow, EntitlementRow, OperationsStore, TournamentRow, UserRow,
} from './stores.js';
import type { TicketAuditPort } from './application/tickets.js';

export * from './application/tickets.js';
export type { OperationsStore, TicketStore } from './stores.js';
export { createOperationsStore } from './infrastructure/store.js';
export { createTicketStore } from './infrastructure/ticket-store.js';

export type PlatformMember = { role: string; active: boolean };

export function requirePlatformRole(member: PlatformMember | undefined, roles: PlatformRole | PlatformRole[]) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!member?.active || !allowed.includes(member.role as PlatformRole)) {
    throw DomainError.forbidden('Platform role required');
  }
  return true;
}

/** Map billing_actions (+ optional entitlement) for the ops payments surface. Guild entitlement billing only. */
export function mapBillingPaymentRow(action: ActionRow, entitlement?: EntitlementRow | null) {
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

export function mapOpsServerRow(entitlement: EntitlementRow) {
  return {
    guild_id: entitlement.guild_id ?? '',
    plan: entitlement.plan,
    status: entitlement.status,
    payment_status: entitlement.paymentStatus ?? null,
    ends_at: entitlement.expiresAt?.toISOString() ?? entitlement.graceUntil?.toISOString() ?? null,
  };
}

export function mapOpsTournamentRow(row: TournamentRow) {
  return {
    id: row.id,
    name: row.name,
    short_name: row.shortName,
    guild_id: row.guild_id,
    is_verified: row.verifiedAt != null,
  };
}

export function mapOpsDirectoryEdition(row: EditionRow) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    tournament_id: row.tournament_id,
    index: row.index,
  };
}

export function mapOpsDirectoryUser(row: UserRow) {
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
  constructor(private readonly store: OperationsStore, private readonly audit: TicketAuditPort) {}

  private log(actor_id: number, action: string, entityType: string, row: { id: number }) {
    return this.audit({ actor_id, action, entityType, entityId: String(row.id), after: row });
  }

  async listMembers(query: Record<string, string> = {}) {
    const rows = await this.store.members.members();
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
    const row = await this.store.members.insertMember(input);
    if (row === 'taken') throw DomainError.conflict('This user is already a platform member');
    if (row) await this.log(actor_id, 'platform-member.create', 'platform_member', row);
    return row;
  }
  async updateMember(id: number, input: UpdatePlatformMemberDto, actor_id: number) {
    if (input.active === false || (input.role && input.role !== 'owner')) await this.assertOtherOwner(id);
    const row = await this.store.members.updateMember(id, { ...input, updatedAt: new Date() });
    if (!row) throw DomainError.notFound('Platform member not found');
    await this.log(actor_id, 'platform-member.update', 'platform_member', row);
    return row;
  }
  async deleteMember(id: number, actor_id: number) {
    await this.assertOtherOwner(id);
    const row = await this.store.members.deleteMember(id);
    if (!row) throw DomainError.notFound('Platform member not found');
    await this.log(actor_id, 'platform-member.delete', 'platform_member', row);
    return row;
  }

  /** Without an active owner nobody could manage the members again. */
  private async assertOtherOwner(id: number) {
    const member = await this.store.members.member(id);
    if (!member) throw DomainError.notFound('Platform member not found');
    if (member.role !== 'owner' || !member.active) return;
    if (!await this.store.members.hasOtherOwner(id)) throw DomainError.conflict('The platform needs at least one active owner');
  }

  async listRequests(query: Record<string, string> = {}) {
    const rows = await this.store.requests.requests();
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
    return (await this.store.requests.request(id)) ?? null;
  }
  async createRequest(input: CreatePlatformRequestDto) {
    return this.store.requests.insertRequest(input);
  }
  async updateRequest(id: number, payload: Record<string, unknown>) {
    return this.store.requests.updateRequest(id, { payload, updatedAt: new Date() });
  }
  deleteRequest(id: number) { return this.store.requests.deleteRequest(id); }
  async resolveRequest(id: number, status: 'approved' | 'rejected', reviewed_by: number, resolution: Record<string, unknown>) {
    const row = await this.store.requests.decidePending(id, {
      status, reviewed_by, resolution, reviewedAt: new Date(), updatedAt: new Date(),
    });
    if (!row) throw DomainError.conflict('This request does not exist or already has a decision');
    await this.log(reviewed_by, `platform-request.${status}`, 'platform_request', row);
    return row;
  }

  async listOverview() {
    const totals = await this.store.reports.totals();
    return {
      tournaments: totals.tournaments,
      editions: totals.editions,
      openRequests: totals.pendingRequests,
      activeMembers: totals.activeMembers,
      users: totals.users,
      entitlements: totals.entitlements,
      activeEntitlements: totals.activeEntitlements,
      billingActions: totals.billingActions,
      pending_requests: totals.pendingRequests,
      premium_servers: totals.activeEntitlements,
    };
  }

  async listUsersAdmin(query: Record<string, string> = {}) {
    if (query.page == null || query.page === '') return this.store.reports.users();
    const filter = { q: (query.q ?? '').trim(), osu: query.osu };
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100);
    const requested = Math.max(Math.trunc(Number(query.page)) || 1, 1);
    const total = await this.store.reports.countUsers(filter);
    const pages = Math.max(1, Math.ceil(total / limit) || 1);
    const page = Math.min(requested, pages);
    const items = await this.store.reports.usersPage(filter, { limit, offset: (page - 1) * limit });
    return { items, meta: { page, limit, total, pages } };
  }

  /** Ops "payments" = guild entitlement billing_actions (no separate payments API). */
  async listPayments(query: Record<string, string> = {}) {
    const rows = await this.store.reports.payments();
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
    const window = (page: number) => ({ limit, offset: offsetOf(page) });
    const reports = this.store.reports;

    const [tournamentRows, editionRows, userRows, tournamentTotal, editionTotal, userTotal] = await Promise.all([
      reports.findTournaments({ q }, window(tournamentPage)),
      reports.findEditions(q, window(editionPage)),
      reports.findUsers(q, window(userPage)),
      reports.countTournaments({ q }),
      reports.countEditions(q),
      reports.countFoundUsers(q),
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
        tournaments: meta(tournamentPage, tournamentTotal),
        editions: meta(editionPage, editionTotal),
        users: meta(userPage, userTotal),
      },
    };
  }

  /** Guild entitlement directory (manager `/platform/servers`). */
  async listServers(query: OpsServersQuery) {
    const rows = await this.store.reports.serverEntitlements(query.q.trim());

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
    const filter = { id: query.id, q: query.q.trim() };
    const page = query.page;
    const limit = query.id && !page ? 1 : query.limit;
    const offset = page ? (Math.max(page, 1) - 1) * limit : query.offset;
    const total = await this.store.reports.countTournaments(filter);
    const rows = await this.store.reports.findTournaments(filter, { limit, offset });
    const verified = (row: { is_verified?: boolean }) => {
      if (query.verified === 'yes') return row.is_verified === true;
      if (query.verified === 'no') return row.is_verified !== true;
      return true;
    };
    if (query.verified && page) {
      const all = await this.store.reports.allTournaments(filter);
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
    const pages = Math.max(1, Math.ceil(total / limit) || 1);
    return { items: mapped, meta: { page: Math.min(page, pages), limit, total, pages } };
  }

  async getMember(user_id: string | number) {
    const uid = parseUserId(user_id);
    if (uid == null) return undefined;
    return this.store.members.activeMemberOf(uid);
  }
}
export * from './infrastructure/platform-reads.js';
export { hasOperationsActivity } from './infrastructure/user-activity.js';
