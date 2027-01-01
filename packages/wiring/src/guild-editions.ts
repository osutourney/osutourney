import type { Database } from '@osutourney/database';
import { listEditionsOfTournamentIds } from '@osutourney/edition';
import { listTournamentsWithGuild } from '@osutourney/tournament';

/** Every edition of the tournaments that have a Discord server, with it. */
export async function listGuildEditions(db: Database) {
  const guilds = new Map((await listTournamentsWithGuild(db)).map((row) => [row.id, row.guildId]));
  const editions = await listEditionsOfTournamentIds(db, [...guilds.keys()]);
  return editions.flatMap((edition) => {
    const guildId = guilds.get(edition.tournament_id);
    return guildId ? [{ ...edition, guildId }] : [];
  });
}
