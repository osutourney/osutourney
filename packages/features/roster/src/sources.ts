import type { editions } from '@osutourney/database/edition';
import type { users } from '@osutourney/database/identity';

export type SourceEdition = typeof editions.$inferSelect;
export type SourceUser = typeof users.$inferSelect;

/**
 * What roster asks the modules that own editions, tournaments, people, divisions and matches.
 * `fresh` reads the primary, for checks made right before writing.
 */
export type RosterSources = {
  edition(editionId: number, fresh?: boolean): Promise<SourceEdition | undefined>;
  tournament(tournamentId: number): Promise<{ shortName: string; settings: unknown } | undefined>;
  users(userIds: number[], fresh?: boolean): Promise<SourceUser[]>;
  findUser(
    by: 'osuId' | 'username' | 'osuUsername', value: string,
  ): Promise<{ id: number; discordId: string | null } | undefined>;
  divisions(divisionIds: number[]): Promise<Array<{ id: number; edition_id: number; name: string }>>;
  /** Keeps what osu! says about a user in their profile. */
  saveOsuProfile(
    userId: number,
    osuIdentity: Record<string, unknown>,
    columns: { avatarUrl: string | null; countryCode: string | null },
  ): Promise<unknown>;
  /** Whether matches or scores name the team. */
  teamHasHistory(teamId: number): Promise<boolean>;
};

export async function usersById(
  sources: Pick<RosterSources, 'users'>, userIds: Array<number | null>, fresh?: boolean,
): Promise<Map<number, SourceUser>> {
  const ids = [...new Set(userIds.flatMap((id) => (id == null ? [] : [id])))];
  if (!ids.length) return new Map();
  return new Map((await sources.users(ids, fresh)).map((user) => [user.id, user]));
}
