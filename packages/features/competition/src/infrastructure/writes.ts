import type { Database } from '@osutourney/database';
import { lobbies, matches, rounds } from '@osutourney/database/competition';
import { and, eq, inArray, or, sql } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function insertLobby(db: Pick<Database, 'insert'>, lobby: typeof lobbies.$inferInsert) {
  return db.insert(lobbies).values(lobby);
}

/** A patch whose `settings` adds its keys to the stored ones: Bancho and the bot write them too. */
export function mergingSettings<Patch extends { settings?: unknown }>({ settings, ...columns }: Patch) {
  if (settings === undefined) return columns;
  return { ...columns, settings: sql`coalesce(${lobbies.settings}, '{}'::jsonb) || ${JSON.stringify(settings)}::jsonb` };
}

export function updateLobbyRow(db: Pick<Database, 'update'>, id: number, values: Partial<typeof lobbies.$inferInsert>) {
  return db.update(lobbies).set({ updatedAt: new Date(), ...values }).where(eq(lobbies.id, id));
}

export function mergeLobbySettingsRow(db: Pick<Database, 'update'>, id: number, values: Record<string, unknown>, columns: { externalId?: string } = {}) {
  return db.update(lobbies).set({
    ...columns,
    settings: sql`coalesce(${lobbies.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
    updatedAt: new Date(),
  }).where(eq(lobbies.id, id));
}

/** For lists (staff, teams): `change` sees the settings with the row locked until they are saved. */
export function changeLobbySettingsRow(db: Pick<Database, 'transaction'>, id: number, change: (settings: unknown) => Record<string, unknown>) {
  return db.transaction(async (tx) => {
    const [lobby] = await tx.select({ settings: lobbies.settings }).from(lobbies).where(eq(lobbies.id, id)).for('update');
    if (!lobby) return undefined;
    const [saved] = await mergeLobbySettingsRow(tx, id, change(lobby.settings)).returning();
    return saved;
  });
}

export function rescheduleLobbies(db: Pick<Database, 'update'>, ids: number[], scheduledAt: Date, updatedAt = new Date()) {
  return db.update(lobbies).set({ scheduledAt, updatedAt }).where(inArray(lobbies.id, ids));
}

export function rescheduleMatchOfLobby(db: Pick<Database, 'update'>, lobbyId: number, scheduledAt: Date) {
  return db.update(matches).set({ scheduledAt, updatedAt: new Date() }).where(eq(matches.lobby_id, lobbyId));
}

export function rescheduleMatchesOfLobbies(db: Pick<Database, 'update'>, editionId: number, lobbyIds: number[], scheduledAt: Date, updatedAt = new Date()) {
  return db.update(matches).set({ scheduledAt, updatedAt })
    .where(and(eq(matches.edition_id, editionId), inArray(matches.lobby_id, lobbyIds)));
}

/** Matches and lobbies of divisions that are about to be deleted; their rounds and brackets cascade. */
export async function deleteDivisionPlay(db: Pick<Database, 'select' | 'delete'>, divisionIds: number[]) {
  if (divisionIds.length === 0) return;
  const roundIds = (await db.select({ id: rounds.id }).from(rounds).where(inArray(rounds.division_id, divisionIds)))
    .map((row) => row.id);
  for (const table of [matches, lobbies] as const) {
    await db.delete(table).where(or(
      inArray(table.division_id, divisionIds),
      roundIds.length > 0 ? inArray(table.round_id, roundIds) : undefined,
    ));
  }
}
