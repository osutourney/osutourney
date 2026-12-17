import { describe, expect, it, vi } from 'vitest';
import { createCoalescer } from './index.js';

describe('createCoalescer', () => {
  it('runs loader once for concurrent keys', async () => {
    const coalesce = createCoalescer<number>();
    const load = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return 42;
    });

    const [a, b, c] = await Promise.all([
      coalesce('k', load),
      coalesce('k', load),
      coalesce('k', load),
    ]);

    expect(a).toBe(42);
    expect(b).toBe(42);
    expect(c).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
