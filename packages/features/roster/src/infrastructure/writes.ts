import { type Database, patchJson } from '@osutourney/database';
import { players, staffMembers, teamDrafts, teamInvites, teams } from '@osutourney/database/roster';
import { and, eq, inArray } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function insertTeam(db: Pick<Database, 'insert'>, team: typeof teams.$inferInsert) {
  return db.insert(teams).values(team);
}

export function updateTeam(db: Pick<Database, 'update'>, id: number, values: Partial<typeof teams.$inferInsert>) {
  return db.update(teams).set({ updatedAt: new Date(), ...values }).where(eq(teams.id, id));
}

export function updatePlayer(db: Pick<Database, 'update'>, id: number, values: Partial<typeof players.$inferInsert>) {
  return db.update(players).set({ updatedAt: new Date(), ...values }).where(eq(players.id, id));
}

export function updatePlayersOfTeam(db: Pick<Database, 'update'>, teamId: number, values: Partial<typeof players.$inferInsert>) {
  return db.update(players).set({ updatedAt: new Date(), ...values }).where(eq(players.team_id, teamId));
}

export function upsertTeamInvite(db: Pick<Database, 'insert'>, team_id: number, user_id: number, values: { invited_by: number; expiresAt: Date | null }) {
  return db.insert(teamInvites)
    .values({ team_id, user_id, ...values })
    .onConflictDoUpdate({
      target: [teamInvites.team_id, teamInvites.user_id],
      set: { ...values, status: 'pending', respondedAt: null, updatedAt: new Date() },
    });
}

export function answerTeamInvite(db: Pick<Database, 'update'>, id: number, status: 'accepted' | 'declined') {
  return db.update(teamInvites).set({ status, respondedAt: new Date(), updatedAt: new Date() }).where(eq(teamInvites.id, id));
}

/** Writes only these keys of the settings. */
export function patchTeamSettings(
  db: Pick<Database, 'update'>, id: number, set: Record<string, unknown>, remove?: string,
  values: Partial<typeof teams.$inferInsert> = {},
) {
  return updateTeam(db, id, { ...values, settings: patchJson(teams.settings, set, remove) });
}

/** Everything of the roster that points at those divisions of an edition points at `toId`. */
export async function moveDivisionRoster(db: Pick<Database, 'update'>, editionId: number, fromIds: number[], toId: number) {
  for (const table of [teams, players, staffMembers, teamDrafts] as const) {
    await db.update(table).set({ division_id: toId, updatedAt: new Date() })
      .where(and(eq(table.edition_id, editionId), inArray(table.division_id, fromIds)));
  }
}
