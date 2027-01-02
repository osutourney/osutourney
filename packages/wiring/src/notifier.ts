import type { Database } from '@osutourney/database';
import { readEditionWithTournament } from '@osutourney/edition';
import { createNotificationStore, NotifyService } from '@osutourney/notify';
import { readGuildTournamentSettings, readTournament } from '@osutourney/tournament';
import { messageLook } from './message-look.js';

/** Notices in the language of the edition's tournament, or of the server's one. */
export function createNotifyService(
  { dbRead, dbWrite }: { dbRead: Database; dbWrite: Database },
  queue: ConstructorParameters<typeof NotifyService>[1],
): NotifyService {
  return new NotifyService(createNotificationStore({ dbRead, dbWrite }), queue, {
    ofEdition: async (id) => (await readEditionWithTournament(dbRead, id, readTournament))?.tournamentSettings,
    ofGuild: (guildId) => readGuildTournamentSettings(dbRead, guildId),
    look: (id) => messageLook(dbRead, id),
  });
}
