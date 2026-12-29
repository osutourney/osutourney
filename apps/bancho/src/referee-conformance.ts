/** `map.finished` comes from the host alone. Stops compiling when the API accepts a command the referee does not, or the reverse. */
import type { RefereeDispatch } from '@osutourney/autoreferee';
import type { refereeDispatchTypeSchema } from '@osutourney/contracts/api-inputs';
import type { Expect } from '@osutourney/contracts/view-conforms';
import type { z } from 'zod';

type Accepted = z.infer<typeof refereeDispatchTypeSchema>;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export type RefereeConformance = Expect<Same<Accepted, Exclude<RefereeDispatch['type'], 'map.finished'>>>;
