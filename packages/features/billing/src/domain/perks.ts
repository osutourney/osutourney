import type { PerkAudience, PerkKind } from '@osutourney/contracts';

export type Perk = {
  kind: PerkKind;
  name: string;
  description: string;
  amount: number;
  reference: string;
  audience: PerkAudience;
  active: boolean;
};

/** What the switched-on perks add up to for one tournament. */
export type PerkEffects = {
  freeEditions: number;
  lobbies: number;
  bonusCredits: number;
  /** The best discount; several do not stack. */
  discount?: { percent: number; paddleId: string };
  premium: boolean;
  shown: { name: string; description: string }[];
};

export const NO_PERKS: PerkEffects = {
  freeEditions: 0, lobbies: 0, bonusCredits: 0, premium: false, shown: [],
};

export function perkEffects(perks: readonly Perk[], isSupporter: boolean): PerkEffects {
  const mine = perks.filter((perk) => perk.active && (perk.audience === 'everyone' || isSupporter));
  const sum = (kind: PerkKind) => mine
    .filter((perk) => perk.kind === kind).reduce((total, perk) => total + perk.amount, 0);
  const [best] = mine
    .filter((perk) => perk.kind === 'pack_discount' && perk.reference)
    .sort((a, b) => b.amount - a.amount);
  return {
    freeEditions: sum('free_editions'),
    lobbies: sum('extra_lobbies'),
    bonusCredits: sum('bonus_credits'),
    discount: best ? { percent: best.amount, paddleId: best.reference } : undefined,
    premium: mine.some((perk) => perk.kind === 'premium_features'),
    shown: mine.map(({ name, description }) => ({ name, description })),
  };
}
