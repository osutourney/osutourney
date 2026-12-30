/** What staging access needs from its own table. The rules depend on this; `infrastructure/` answers it. */
import type { stagingAccess } from '@osutourney/database/staging-access';

export type GrantRow = typeof stagingAccess.$inferSelect;
export type NewGrant = typeof stagingAccess.$inferInsert;

export type StagingAccessStore = {
  /** Newest first. */
  grants(): Promise<GrantRow[]>;
  /** Neither revoked nor expired at `now`. */
  activeGrant(userId: number, now: Date): Promise<GrantRow | undefined>;
  /** The newest of any state. */
  latestGrant(userId: number): Promise<GrantRow | undefined>;
  insertGrant(values: NewGrant): Promise<GrantRow | undefined>;
  updateGrant(id: number, values: Partial<NewGrant>): Promise<GrantRow | undefined>;
};
