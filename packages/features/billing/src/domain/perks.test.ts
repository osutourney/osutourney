import { describe, expect, it } from 'vitest';
import { perkEffects, type Perk } from './perks.js';

const perk = (patch: Partial<Perk>): Perk => ({
  kind: 'custom', name: 'n', description: '', amount: 0, reference: '',
  audience: 'supporters', active: true, ...patch,
});

describe('donation perks', () => {
  it('gives supporter perks only to supporters and skips the switched-off ones', () => {
    const perks = [
      perk({ kind: 'free_editions', amount: 1 }),
      perk({ kind: 'extra_lobbies', amount: 2, audience: 'everyone' }),
      perk({ kind: 'bonus_credits', amount: 5, active: false }),
    ];
    expect(perkEffects(perks, false)).toMatchObject({ freeEditions: 0, lobbies: 2, bonusCredits: 0 });
    expect(perkEffects(perks, true)).toMatchObject({ freeEditions: 1, lobbies: 2, bonusCredits: 0 });
  });

  it('applies the best discount instead of adding them', () => {
    const effects = perkEffects([
      perk({ kind: 'pack_discount', amount: 10, reference: 'dsc_a' }),
      perk({ kind: 'pack_discount', amount: 25, reference: 'dsc_b' }),
    ], true);
    expect(effects.discount).toEqual({ percent: 25, paddleId: 'dsc_b' });
  });
});
