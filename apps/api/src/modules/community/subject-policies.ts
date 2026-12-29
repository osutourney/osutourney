/** Who reads and writes each kind of thread. A new use of comments adds its rule here. */
import type { FeedbackPlace, FeedbackPlaces, SubjectAccess, SubjectPolicy } from '@osutourney/community';
import type { MappoolService } from '@osutourney/mappool';
import { StaffCapability } from '@osutourney/roster';
import { viewerHasCapability, type ViewerCapabilityDeps } from '../roster/viewer-capability.js';

const NOBODY: SubjectAccess = { read: false, write: false };

export function subjectPolicies(
  viewer: ViewerCapabilityDeps,
  mappools: Pick<MappoolService, 'editionOfPool' | 'editionOfSuggestion'>,
  places: FeedbackPlaces,
): Record<string, SubjectPolicy> {
  /** Public places: anyone reads, signed-in people write. */
  const open = (place: FeedbackPlace | null, userId: number | null, writable = true): SubjectAccess =>
    place ? { read: true, write: writable && userId != null } : NOBODY;
  const numeric = (key: string) => (/^\d{1,15}$/.test(key) ? Number(key) : 0);
  /** Threads of a pool are for the staff who may see it unpublished; never for the public. */
  const poolStaff = async (editionId: number | null, userId: number | null): Promise<SubjectAccess> => {
    if (editionId == null || userId == null) return NOBODY;
    const allowed = await viewerHasCapability(viewer, editionId, String(userId), StaffCapability.ViewHiddenMappools);
    return allowed ? { read: true, write: true } : NOBODY;
  };
  return {
    tournament_wall: { access: async (key, userId) => open(await places.tournament(numeric(key)), userId) },
    mappool_review: {
      reviews: true,
      access: async (key, userId) => open(await places.mappool(numeric(key)), userId),
    },
    /** Written once the edition is being played or is over. */
    edition_review: {
      reviews: true,
      access: async (key, userId) => {
        const place = await places.edition(numeric(key));
        return open(place, userId, ['active', 'completed', 'archived'].includes(place?.editionStatus ?? ''));
      },
    },
    /** `mappoolId:osuBeatmapId`: one thread per map of a pool, proposed or selected; its stars rate the map. */
    pool_map: {
      reviews: true,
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
