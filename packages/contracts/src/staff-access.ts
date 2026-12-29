import { z } from 'zod';

/**
 * Staff capability names shared with the web app. The enum that enforces them
 * lives in `@osutourney/roster`; a parity test there keeps both lists equal.
 */
export const STAFF_CAPABILITY_VALUES = [
  'readDashboard',
  'manageAll',
  'manageScreenings',
  'modifyScores',
  'modifyLobbies',
  'modifyBracketNodes',
  'viewHiddenMappools',
  'uploadReplays',
  'modifyMappools',
  'modifyOwnMappedBeatmaps',
  'joinLobbyAsStreamer',
  'joinLobbyAsCaster',
  'joinLobbyAsReferee',
  'manageScopedRoster',
  'customizePortal',
] as const;

export const staffCapabilitySchema = z.enum(STAFF_CAPABILITY_VALUES);
export type StaffCapabilityName = z.infer<typeof staffCapabilitySchema>;

/** What the authenticated user may do in one edition (`GET user/editions/:id/capabilities`). */
export const staffAccessSchema = z.object({
  roles: z.array(z.string()),
  capabilities: z.array(staffCapabilitySchema),
  /** Access comes from owning/administering the host Discord guild, not a staff row. */
  isGuildAdmin: z.boolean(),
  /** Scoped capabilities (roster, screenings) only apply inside this scope. */
  scope: z.object({
    scopeType: z.enum(['country', 'region', 'division']).nullable(),
    regionCodes: z.array(z.string()),
    divisionId: z.string().nullable(),
  }),
});
export type StaffAccess = z.infer<typeof staffAccessSchema>;
