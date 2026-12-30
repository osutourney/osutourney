import { sql, type SQLWrapper } from 'drizzle-orm';

/** Writes only the named keys of a JSON column, so two writers at once do not undo each other. */
export function patchJson(column: SQLWrapper, values: Record<string, unknown>, remove?: string): Record<string, unknown> {
  const kept = remove
    ? sql`(coalesce(${column}, '{}'::jsonb) - ${remove}::text)`
    : sql`coalesce(${column}, '{}'::jsonb)`;
  return sql`${kept} || ${JSON.stringify(values)}::jsonb` as unknown as Record<string, unknown>;
}
