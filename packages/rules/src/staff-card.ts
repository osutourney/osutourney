/**
 * Staff shown on tournament / edition cards: everyone active on the edition, most
 * important first (hosts, co-hosts, …), so the avatar stack reads like a credits line.
 */
export const STAFF_CARD_ROLE_ORDER = [
  'host',
  'co_host',
  'regional_host',
  'sponsor',
  'referee',
  'streamer',
  'caster',
  'mappooler',
  'mapper',
  'screener',
  'playtester',
  'replayer',
  'designer',
] as const;

/** Roles a user can apply for from the public registration page (hosts approve them). */
export const STAFF_APPLY_ROLES = [
  'host',
  'co_host',
  'sponsor',
  'streamer',
  'caster',
  'referee',
  'screener',
  'playtester',
  'replayer',
  'mappooler',
  'mapper',
  'designer',
] as const;

/** `co_host` → "Co host": the label the site shows for an option value without a catalog key. */
export function humanizeOptionValue(value: string): string {
  if (value === 'co_host') return 'Co-host';
  const cleaned = value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return value;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Avatars a card shows before collapsing the rest into "+N". */
export const STAFF_CARD_LIMIT = 12;

export type StaffCardPerson = { name: string; avatar: string | null; role: string };

export type StaffCardRow = { username: string; avatarUrl: string | null; roles: unknown };

function roleRank(role: string): number {
  const index = (STAFF_CARD_ROLE_ORDER as readonly string[]).indexOf(role);
  return index < 0 ? STAFF_CARD_ROLE_ORDER.length : index;
}

/** Highest-ranked role of a staff member; legacy `admin` counts as co-host. */
export function primaryStaffRole(roles: unknown): string {
  const list = Array.isArray(roles) ? roles.map((role) => (String(role) === 'admin' ? 'co_host' : String(role))) : [];
  if (!list.length) return 'staff';
  return [...list].sort((a, b) => roleRank(a) - roleRank(b))[0]!;
}

/**
 * Ranks staff for a card: by primary role (host → co-host → … → designer), then by name.
 * Duplicates (same user listed twice) are merged. Returns the first `limit` and the real total.
 */
export function rankStaffForCard(
  rows: StaffCardRow[],
  limit: number = STAFF_CARD_LIMIT,
): { people: StaffCardPerson[]; total: number } {
  const byName = new Map<string, StaffCardPerson>();
  for (const row of rows) {
    if (!row.username) continue;
    const role = primaryStaffRole(row.roles);
    const current = byName.get(row.username);
    if (current && roleRank(current.role) <= roleRank(role)) continue;
    byName.set(row.username, { name: row.username, avatar: row.avatarUrl ?? null, role });
  }
  const ranked = [...byName.values()].sort(
    (a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name),
  );
  return { people: ranked.slice(0, Math.max(0, limit)), total: ranked.length };
}
