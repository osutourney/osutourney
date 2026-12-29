import { describe, expect, it, vi } from 'vitest';
import type { RoundRepository } from '../domain/index.js';
import { createRound } from './rounds-brackets.js';

const input = { index: 0, name: 'R1', settings: {} };

describe('createRound', () => {
  const repo = () => ({ create: vi.fn(async () => ({ id: 1 })) });
  const audit = vi.fn(async () => undefined);

  it('rejects a round that would belong to no edition', async () => {
    const rounds = repo();
    await expect(createRound(rounds as unknown as RoundRepository, audit, input)).rejects.toThrow('division_id is required');
    expect(rounds.create).not.toHaveBeenCalled();
  });

  it('takes a round of a division or of a legacy phase', async () => {
    for (const parent of [{ division_id: 1 }, { phase_id: 1 }]) {
      const rounds = repo();
      await createRound(rounds as unknown as RoundRepository, audit, { ...input, ...parent });
      expect(rounds.create).toHaveBeenCalledOnce();
    }
  });
});
