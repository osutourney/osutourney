import type { Database } from '@osutourney/database';
import { scheduleRequests, teamSheets, teamWorkspaces, userAvailabilities } from '@osutourney/database/product';
import { eq } from 'drizzle-orm';

export async function productResourceParent(
  db: Database,
  kind: 'teamSheet' | 'workspace' | 'availability' | 'scheduleRequest',
  id: number,
) {
  switch (kind) {
    case 'teamSheet': {
      const [row] = await db.select({ teamId: teamSheets.team_id }).from(teamSheets).where(eq(teamSheets.id, id)).limit(1);
      return row;
    }
    case 'workspace': {
      const [row] = await db.select({ teamId: teamWorkspaces.team_id }).from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).limit(1);
      return row;
    }
    case 'availability': {
      const [row] = await db.select({ editionId: userAvailabilities.edition_id }).from(userAvailabilities).where(eq(userAvailabilities.id, id)).limit(1);
      return row;
    }
    case 'scheduleRequest': {
      const [row] = await db.select({ editionId: scheduleRequests.edition_id }).from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
      return row;
    }
  }
}

/** Where an image URL can be written. */
export const productImageColumns = [
  [teamWorkspaces, [teamWorkspaces.settings]],
  [teamSheets, [teamSheets.content]],
] satisfies Array<[unknown, unknown[]]>;

export async function readWorkspace(db: Database, workspaceId: number) {
  const [row] = await db.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, workspaceId)).limit(1);
  return row;
}
