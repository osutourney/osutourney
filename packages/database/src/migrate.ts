import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

/** Schema already present (bootstrap / partial prior run) — safe to skip. */
const SKIP_CODES = new Set([
  '42710', // duplicate_object (constraint, type, …)
  '42P07', // duplicate_table / duplicate_relation
  '42701', // duplicate_column
  '42P16', // invalid_table_definition sometimes used for dup identity
]);

function postgresCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function splitStatements(body: string): string[] {
  return body
    .split(/-->\s*statement-breakpoint/g)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

async function migrate() {
  const url =
    process.env.DATABASE_WRITE_URL ??
    'postgres://osutourney:osutourney@localhost:5432/osutourney';
  const sql = postgres(url, { max: 1 });
  const dir = join(import.meta.dirname, '..', 'drizzle');
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await sql`CREATE TABLE IF NOT EXISTS drizzle_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`;

  for (const file of files) {
    const id = file;
    const existing = await sql`SELECT id FROM drizzle_migrations WHERE id = ${id}`;
    if (existing.length > 0) {
      continue;
    }
    const body = readFileSync(join(dir, file), 'utf8');
    const statements = splitStatements(body);
    console.log(`applying ${id} (${statements.length || 1} statement(s))`);
    const chunks = statements.length > 0 ? statements : [body.trim()].filter(Boolean);
    for (const statement of chunks) {
      try {
        await sql.unsafe(statement);
      } catch (error) {
        const code = postgresCode(error);
        if (code && SKIP_CODES.has(code)) {
          console.warn(
            `skip ${id} [${code}]: ${statement.replace(/\s+/g, ' ').slice(0, 96)}`,
          );
          continue;
        }
        throw error;
      }
    }
    await sql`INSERT INTO drizzle_migrations (id) VALUES (${id})`;
    console.log(`applied ${id}`);
  }

  await sql.end();
}

migrate().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
