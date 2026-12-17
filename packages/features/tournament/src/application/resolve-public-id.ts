export { parseEntityId, type DomainId } from '@osutourney/contracts';

import { parseEntityId } from '@osutourney/contracts';

export function isNumericSidRef(value: string): boolean {
  return parseEntityId(value) != null;
}

/** @deprecated UUID refs are no longer accepted. */
export function isUuidRef(_value: string): boolean {
  return false;
}

/** Resolve public route param to tournament id (bigint PK). */
export async function resolveTournamentId(
  _db: unknown,
  ref: string | number,
): Promise<number | null> {
  return parseEntityId(ref);
}

/** Resolve public route param to edition id (bigint PK). */
export async function resolveEditionId(
  _db: unknown,
  ref: string | number,
): Promise<number | null> {
  return parseEntityId(ref);
}