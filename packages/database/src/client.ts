import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { schema } from './schema.js';

export type Database = ReturnType<typeof createDb>;

export function createDb(connectionUrl: string) {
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
