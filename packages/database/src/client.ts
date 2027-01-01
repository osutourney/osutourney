import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { schema } from './schema.js';

/** Named, so declarations refer to it instead of writing out every table each time. */
export interface Database extends PostgresJsDatabase<typeof schema> {
  $client: ReturnType<typeof postgres>;
}

export function createDb(connectionUrl: string): Database {
  const client = postgres(connectionUrl, { max: 10 });
  return drizzle(client, { schema });
}

export type DbPair = {
  dbWrite: Database;
  dbRead: Database;
};

export function createDbPair(writeUrl: string, readUrl: string): DbPair {
  const dbWrite = createDb(writeUrl);
  if (writeUrl === readUrl) {
    return { dbWrite, dbRead: dbWrite };
  }
  return { dbWrite, dbRead: createDb(readUrl) };
}
