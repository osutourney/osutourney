import { DomainError } from '@osutourney/domain-kit';
import { describe, expect, it } from 'vitest';
import { domainErrorResponse } from './domain-error.filter.js';

describe('domainErrorResponse', () => {
  it.each([
    ['not_found', 404], ['forbidden', 403], ['invalid', 400], ['conflict', 409], ['unauthorized', 401], ['upstream', 502],
  ] as const)('maps %s to %i', (kind, status) => {
    const { statusCode, body } = domainErrorResponse(new DomainError('boom', kind));
    expect(statusCode).toBe(status);
    expect(body).toMatchObject({ statusCode: status, message: 'boom' });
  });

  it('exposes the optional code', () => {
    expect(domainErrorResponse(DomainError.conflict('dup', 'DUPLICATE')).body.code).toBe('DUPLICATE');
  });
});
