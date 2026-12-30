import type { Database } from '@osutourney/database';
import { readEditionGuildId } from '@osutourney/edition';
import { readTournament } from '@osutourney/tournament';

export const guildOfEdition = (db: Database, editionId: number) => readEditionGuildId(db, editionId, readTournament);
