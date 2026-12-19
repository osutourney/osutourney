import { describe, expect, it } from 'vitest';
import { DomainError, isDomainError } from './domain-error.js';

describe('DomainError', () => {
  it('carries kind and message and is an Error', () => {
    const error = DomainError.forbidden('nope', 'X');
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ domainKind: 'forbidden', code: 'X', message: 'nope' });
  });

  it('is recognised by brand, not only by class identity', () => {
    const foreign = Object.assign(new Error('x'), { domainKind: 'not_found' });
    expect(isDomainError(foreign)).toBe(true);
    expect(isDomainError(new Error('x'))).toBe(false);
    expect(isDomainError('x')).toBe(false);
  });
});
