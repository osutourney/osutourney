import { DomainError } from '@osutourney/domain-kit';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { z as z4 } from 'zod/v4';
import { domainErrorResponse, validationErrorResponse } from './domain-error.filter.js';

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

describe('validationErrorResponse', () => {
  it.each([['v3', z], ['v4', z4]] as const)('answers 400 naming the field (zod %s)', (_version, zod) => {
    const { error } = zod.object({ team: zod.object({ name: zod.string() }) }).safeParse({ team: {} });
    const response = validationErrorResponse(error);
    expect(response).toMatchObject({ statusCode: 400, body: { code: 'INVALID_INPUT' } });
    expect(response!.body.message).toMatch(/^team\.name: /);
  });

  it('leaves other errors alone', () => {
    expect(validationErrorResponse(new Error('boom'))).toBeNull();
    expect(validationErrorResponse(null)).toBeNull();
  });
});
