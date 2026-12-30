/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { EditionView, EligibilityPolicyView } from '@osutourney/contracts/entity-views';
import type { Conforms, Expect } from '@osutourney/contracts/view-conforms';
import type { editions, eligibilityPolicies } from '@osutourney/database/edition';

export type ViewConformance = [
  Expect<Conforms<typeof editions.$inferSelect, EditionView>>,
  Expect<Conforms<typeof eligibilityPolicies.$inferSelect, EligibilityPolicyView>>,
];
