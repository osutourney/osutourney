import { describe, expect, it } from 'vitest';
import { createCoalescer } from '@osutourney/coalesce';

describe('api smoke', () => {
  it('coalesces identical loads', async () => {
    const coalesce = createCoalescer<string>();
    let calls = 0;
    const load = async () => {
      calls += 1;
      return 'ok';
    };
    const [a, b] = await Promise.all([coalesce('x', load), coalesce('x', load)]);
    expect(a).toBe('ok');
    expect(b).toBe('ok');
    expect(calls).toBe(1);
  });
});
