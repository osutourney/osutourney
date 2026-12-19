/**
 * Business-rule failure carrying an HTTP-agnostic kind. The API maps the kind to
 * a status (404/403/400/409/401) in one global filter, so feature code never
 * imports Nest and never throws a bare `Error` for an expected failure.
 */
export type DomainErrorKind = 'not_found' | 'forbidden' | 'invalid' | 'conflict' | 'unauthorized' | 'upstream';

const KINDS: readonly DomainErrorKind[] = ['not_found', 'forbidden', 'invalid', 'conflict', 'unauthorized', 'upstream'];

export class DomainError extends Error {
  constructor(message: string, readonly domainKind: DomainErrorKind, readonly code?: string) {
    super(message);
    this.name = 'DomainError';
  }

  static notFound(message: string, code?: string) {
    return new DomainError(message, 'not_found', code);
  }

  static forbidden(message: string, code?: string) {
    return new DomainError(message, 'forbidden', code);
  }

  static invalid(message: string, code?: string) {
    return new DomainError(message, 'invalid', code);
  }

  static conflict(message: string, code?: string) {
    return new DomainError(message, 'conflict', code);
  }

  static unauthorized(message: string, code?: string) {
    return new DomainError(message, 'unauthorized', code);
  }

  /** A dependency (osu!, Discord, ...) failed or rejected the request. */
  static upstream(message: string, code?: string) {
    return new DomainError(message, 'upstream', code);
  }
}

/** Brand check (not `instanceof`) so duplicate package copies in the workspace still match. */
export function isDomainError(error: unknown): error is DomainError {
  return error instanceof Error
    && KINDS.includes((error as { domainKind?: DomainErrorKind }).domainKind as DomainErrorKind);
}
