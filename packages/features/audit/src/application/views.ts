import { auditEditionId } from '../domain/context.js';
import type { AuditDirectory, AuditLogFilter, AuditLogRow, AuditStore } from '../stores.js';

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function presentAuditRow(row: AuditLogRow, actor?: { username: string; avatarUrl: string | null } | null) {
  const meta = asObject(row.metadata);
  const fallbackKind = actor ? 'user' : 'system';
  return {
    id: row.id,
    action: row.action,
    resource_type: row.entityType,
    resource_id: row.entityId,
    occurred_at: row.createdAt,
    actor_id: row.actor_id,
    actor_name: actor?.username ?? (typeof meta.actor_name === 'string' ? meta.actor_name : null),
    actor_avatar: actor?.avatarUrl ?? (typeof meta.actor_avatar === 'string' ? meta.actor_avatar : null),
    actor_kind: typeof meta.actor_kind === 'string' ? meta.actor_kind : fallbackKind,
    before: asObject(row.before),
    after: asObject(row.after),
    request_id: typeof meta.request_id === 'string' ? meta.request_id : null,
    ip: typeof meta.ip === 'string' ? meta.ip : null,
    user_agent: typeof meta.user_agent === 'string' ? meta.user_agent : null,
    edition_id: auditEditionId({ ...row, metadata: meta }),
    subject: null as null | {
      title?: string;
      subtitle?: string;
      image?: string;
      status?: string;
      missing?: boolean;
      facts?: Array<{ key: string; value: string }>;
    },
  };
}

/** Each row with its actor, when the actor is a user. */
async function presentRows(directory: AuditDirectory, rows: AuditLogRow[]) {
  const ids = [...new Set(rows.flatMap((row) => (row.actor_id == null ? [] : [row.actor_id])))];
  const people = new Map((ids.length ? await directory.people(ids) : []).map((person) => [person.id, person]));
  return rows.map((row) => {
    const person = row.actor_id == null ? undefined : people.get(row.actor_id);
    return presentAuditRow(row, person ? { username: person.name, avatarUrl: person.avatarUrl } : null);
  });
}

export async function editionAuditPage(
  store: AuditStore,
  directory: AuditDirectory,
  editionId: number,
  query: Record<string, string> = {},
) {
  const paged = query.page != null && String(query.page).trim() !== '';
  const limit = paged ? Math.min(Math.max(Math.trunc(Number(query.limit)) || 20, 1), 100) : 200;
  const page = paged ? Math.max(Math.trunc(Number(query.page)) || 1, 1) : 1;
  const needle = (query.q ?? '').trim();
  const filter: AuditLogFilter = {
    editionId,
    ...(needle ? { text: needle, actorIds: await directory.userIdsNamed(needle) } : {}),
    action: query.action,
    resource: query.resource,
    from: query.from,
    to: query.to,
  };
  const total = paged ? await store.countLogs(filter) : 0;
  const rows = await store.listLogs(filter, { limit, offset: paged ? (page - 1) * limit : 0 });
  const items = await presentRows(directory, rows);
  if (!paged) return items;
  const facetRows = await store.logFacets(editionId);
  return {
    items,
    meta: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit) || 1),
      facets: {
        actions: [...new Set(facetRows.map((row) => row.action).filter(Boolean))].sort(),
        resources: [...new Set(facetRows.map((row) => row.resource).filter(Boolean))].sort(),
      },
    },
  };
}

export async function editionAuditEntry(
  store: AuditStore, directory: AuditDirectory, editionId: number, logId: number,
) {
  const row = await store.findLog(editionId, logId);
  const [item] = await presentRows(directory, row ? [row] : []);
  return item ?? null;
}

export async function guildAuditLog(store: AuditStore, directory: AuditDirectory, guildId: string) {
  const editions = new Map((await directory.editionsOfGuild(guildId)).map((row) => [String(row.editionId), row]));
  if (!editions.size) return [];
  const rows = await store.listLogsOfEditions([...editions.keys()], 200);
  const items = await presentRows(directory, rows.map((row) => row.log));
  return items.map((item, index) => {
    const edition = editions.get(rows[index]!.edition)!;
    return {
      ...item,
      edition_id: edition.editionId,
      edition_name: edition.editionName,
      tournament_id: edition.tournamentId,
      tournament_name: edition.tournamentName,
    };
  });
}
