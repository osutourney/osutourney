/** Shared by the characterization tests: what a use case answered, which pool it used and what changed. */
import { createDb, type Database, type DbPair } from '@osutourney/database';

export const testDatabaseUrl = process.env.TEST_DATABASE_URL;

export function openTestDb(): Database {
  if (!/_test(\?|$)/.test(testDatabaseUrl!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
  return createDb(`${testDatabaseUrl!}?client_min_messages=warning`);
}

const STATEMENTS = new Set(['select', 'insert', 'update', 'delete', 'transaction', 'execute']);

/** A pair that notes which pool each statement of the feature went to. */
export function watchedPair(db: Database, log: string[]): DbPair {
  const watch = (pool: 'read' | 'write') => new Proxy(db, {
    get(target, property) {
      if (typeof property === 'string' && STATEMENTS.has(property)) log.push(`${pool}.${property}`);
      const value = Reflect.get(target, property) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { dbRead: watch('read'), dbWrite: watch('write') };
}

const DAY = 24 * 60 * 60_000;
/** Ids from sequences that no truncate restarts. */
const VOLATILE = new Set(['franchise_id']);

/** Clocks near the run become `<now>`; seeded dates stay as they are. */
export function stable(value: unknown): unknown {
  if (value instanceof Date) {
    return Math.abs(value.getTime() - Date.now()) < DAY ? '<now>' : value.toISOString();
  }
  if (typeof value === 'string') {
    return value.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, (date) =>
      (Math.abs(Date.parse(date) - Date.now()) < DAY ? '<now>' : date));
  }
  if (Array.isArray(value)) return value.map(stable);
  if (value instanceof Map) return [...value].map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [key, VOLATILE.has(key) && item != null ? '<sequence>' : stable(item)]));
  }
  return value;
}

/** Each step's answer or refusal, with the statements it ran. */
export async function runSteps(steps: Array<[string, () => unknown]>, statements: string[]) {
  const answers: unknown[] = [];
  for (const [name, run] of steps) {
    statements.length = 0;
    try {
      const answer = stable(await run());
      answers.push([name, answer, statements.join(' ')]);
    } catch (error) {
      const failure = error as { code?: string; kind?: string; message: string; name: string };
      answers.push([name, { refused: failure.name, kind: failure.kind, code: failure.code, message: stable(failure.message) },
        statements.join(' ')]);
    }
  }
  return answers;
}
