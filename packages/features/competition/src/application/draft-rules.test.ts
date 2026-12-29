import { describe, expect, it } from 'vitest';
import { ruled } from './draft-rules.js';

describe('ruled', () => {
  it('turns a broken draft rule into a conflict with its message', () => {
    expect(() => ruled(() => { throw new Error('A banned map cannot be picked'); }))
      .toThrow(expect.objectContaining({ domainKind: 'conflict', message: 'A banned map cannot be picked' }));
  });

  it('leaves a programming error as it is', () => {
    const bug = new TypeError('x is undefined');
    expect(() => ruled(() => { throw bug; })).toThrow(bug);
  });
});
