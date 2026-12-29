import { DomainError } from '@osutourney/domain-kit';

/**
 * Runs a step of the draft engine, which says which rule was broken with a plain `Error`, so
 * the caller gets that message as a conflict instead of a server error.
 */
export function ruled<T>(step: () => T): T {
  try {
    return step();
  } catch (error) {
    // Anything more specific (a TypeError…) is a bug, not a broken rule.
    if (error instanceof Error && error.constructor === Error) throw DomainError.conflict(error.message);
    throw error;
  }
}
