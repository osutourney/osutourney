import { planDivisionRounds } from '@osutourney/contracts/round-templates';
import { describe, expect, it } from 'vitest';
import { staleRounds } from './round-automation.js';

const round = (id: number, code: string | null, patch: object = {}, settings: object = {}) => ({
  id, name: code ?? 'Showmatch', division_id: 1, startsAt: null, endsAt: null, settings: { ...(code ? { code } : {}), ...settings }, ...patch,
});
const plan = planDivisionRounds({ enabledCodes: ['sf', 'f'], bracketType: 'single' });
const stale = (rows: Array<ReturnType<typeof round>>, pools?: Set<number>) => staleRounds(rows, plan, pools).map((row) => row.id);

describe('staleRounds', () => {
  it('drops the rounds of a previous format', () => {
    expect(stale([round(1, 'groups'), round(2, 'ro16'), round(3, 'sf'), round(4, 'lr1', { startsAt: new Date() }, { mappool_id: 5 })]))
      .toEqual([1, 2, 4]);
  });

  it('keeps what staff made or set up', () => {
    expect(stale([
      round(1, null),
      round(2, 'ro16', { startsAt: new Date() }),
      round(3, 'qf', {}, { mappool_id: 5 }),
      round(4, 'lr1', {}, { stageOverride: true }),
      round(5, 'ro32'),
    ], new Set([5]))).toEqual([]);
  });
});
