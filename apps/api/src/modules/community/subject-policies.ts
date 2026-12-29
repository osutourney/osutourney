/** Who reads, writes and moderates each kind of thread. A new use of comments adds its rule here. */
import type { FeedbackPlace, FeedbackPlaces, SubjectAccess, SubjectPolicy } from '@osutourney/community';
import type { MappoolService } from '@osutourney/mappool';
import { StaffCapability } from '@osutourney/roster';
import { viewerHasCapability, type ViewerCapabilityDeps } from '../roster/viewer-capability.js';

const NOBODY: SubjectAccess = { read: false, write: false, moderate: false };

export function subjectPolicies(
  viewer: ViewerCapabilityDeps,
  mappools: Pick<MappoolService, 'editionOfPool' | 'editionOfSuggestion'>,
  places: FeedbackPlaces,
): Record<string, SubjectPolicy> {
  /** Public places: anyone reads, signed-in people write, hosts moderate. */
  const open = async (
    place: FeedbackPlace | null, userId: number | null, writable = true,
  ): Promise<SubjectAccess> => {
    if (!place) return NOBODY;
    if (userId == null) return { read: true, write: false, moderate: false };
    const moderate = place.editionId != null
      && await viewerHasCapability(viewer, place.editionId, String(userId), StaffCapability.ManageAll);
    return { read: true, write: writable, moderate };
  };
  const numeric = (key: string) => (/^\d{1,15}$/.test(key) ? Number(key) : 0);
  /** Threads of a pool are for the staff who may see it unpublished; never for the public. */
  const poolStaff = async (editionId: number | null, userId: number | null): Promise<SubjectAccess> => {
    if (editionId == null || userId == null) return NOBODY;
    const can = (capability: StaffCapability) =>
      viewerHasCapability(viewer, editionId, String(userId), capability);
    if (!await can(StaffCapability.ViewHiddenMappools)) return NOBODY;
    return { read: true, write: true, moderate: await can(StaffCapability.ManageAll) };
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
