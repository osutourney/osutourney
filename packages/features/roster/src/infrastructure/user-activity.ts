import type { Database } from '@osutourney/database';
import { players, staffMembers, teamInvites, teams } from '@osutourney/database/roster';
import { eq } from 'drizzle-orm';

/** True when the user is in a roster: retiring their account would lose it. */
export async function hasRosterActivity(db: Database, userId: number): Promise<boolean> {
  const found = await Promise.all([
    db.select({ id: players.id }).from(players).where(eq(players.user_id, userId)).limit(1),
    db.select({ id: staffMembers.id }).from(staffMembers).where(eq(staffMembers.user_id, userId)).limit(1),
    db.select({ id: teams.id }).from(teams).where(eq(teams.captain_id, userId)).limit(1),
    db.select({ id: teamInvites.id }).from(teamInvites).where(eq(teamInvites.user_id, userId)).limit(1),
  ]);
  return found.some((rows) => rows.length > 0);
}
