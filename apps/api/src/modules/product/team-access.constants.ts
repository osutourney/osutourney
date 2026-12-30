import type { StaffCapability } from '@osutourney/roster';

export const TEAM_ACCESS_KEY = 'team_access';

export type TeamAccessOptions = {
  /** Kind of resource the id refers to. */
  from: 'team' | 'sheet' | 'workspace';
  /** Where the id is read from. */
  source: { param: string } | { body: string };
  level: 'member' | 'editor' | 'captain';
  /** Staff capability that may act on any team of the edition (reads: ReadDashboard). */
  staff: StaffCapability;
  /** Body field with a user id; a member naming themself passes (e.g. leaving the team). */
  selfBodyField?: string;
};
