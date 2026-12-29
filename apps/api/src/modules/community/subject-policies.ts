/** Who reads, writes and moderates each kind of thread. A new use of comments adds its rule here. */
import type { SubjectAccess, SubjectPolicy } from '@osutourney/community';
import type { MappoolService } from '@osutourney/mappool';
import { StaffCapability } from '@osutourney/roster';
import { viewerHasCapability, type ViewerCapabilityDeps } from '../roster/viewer-capability.js';

const NOBODY: SubjectAccess = { read: false, write: false, moderate: false };

export function subjectPolicies(
  viewer: ViewerCapabilityDeps,
  mappools: Pick<MappoolService, 'editionOfPool' | 'editionOfSuggestion'>,
): Record<string, SubjectPolicy> {
  /** Threads of a pool are for the staff who may see it unpublished; never for the public. */
  const poolStaff = async (editionId: number | null, userId: number | null): Promise<SubjectAccess> => {
    if (editionId == null || userId == null) return NOBODY;
    const can = (capability: StaffCapability) =>
      viewerHasCapability(viewer, editionId, String(userId), capability);
    if (!await can(StaffCapability.ViewHiddenMappools)) return NOBODY;
    return { read: true, write: true, moderate: await can(StaffCapability.ManageAll) };
  };
  return {
    /** `mappoolId:osuBeatmapId`: one thread per map of a pool, proposed or selected. */
    pool_map: {
      access: async (key, userId) => {
        const match = /^(\d+):(\d+)$/.exec(key);
        return match ? poolStaff(await mappools.editionOfPool(Number(match[1])), userId) : NOBODY;
      },
    },
    /** Suggestion id: its votes. */
    suggestion: {
      access: async (key, userId) =>
        /^\d+$/.test(key) ? poolStaff(await mappools.editionOfSuggestion(Number(key)), userId) : NOBODY,
    },
  };
}
