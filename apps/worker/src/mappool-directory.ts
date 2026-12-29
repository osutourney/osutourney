import type { Database } from '@osutourney/database';
import { listEditionGamemodes } from '@osutourney/edition';
import { listUserProfiles } from '@osutourney/identity';
import type { MappoolDirectory } from '@osutourney/mappool';
import { readStaffMember } from '@osutourney/roster';

/** Mappool's questions about people and editions, answered by the modules that own them. */
export function mappoolDirectory(db: Database): MappoolDirectory {
  return {
    profiles: (ids) => listUserProfiles(db, ids),
    editionGamemodes: (ids) => listEditionGamemodes(db, ids),
    staffMember: (editionId, userId) => readStaffMember(db, editionId, userId),
  };
}
