import { describe, expect, it } from 'vitest';
import {
  defaultDivisionLadder, normalizeDivisionLadder, prepareDivisionCreate, presentDivision,
  validateDivisionOrder,
} from './domain/index.js';

describe('validateDivisionOrder', () => {
  it('accepts a complete reordered set', () => {
    expect(() => validateDivisionOrder([1, 2], [2, 1])).not.toThrow();
  });

  it('rejects missing and duplicate divisions', () => {
    expect(() => validateDivisionOrder([1, 2], [1])).toThrow();
    expect(() => validateDivisionOrder([1, 2], [1, 1])).toThrow();
  });
});

describe('normalizeDivisionLadder', () => {
  it('zeros promote counts at the top level', () => {
    expect(normalizeDivisionLadder(1, { promoteCount: 2, relegateCount: 1 }, 3)).toEqual({
      ...defaultDivisionLadder(),
      promoteCount: 0,
      repechagePromoteCount: 0,
      relegateCount: 1,
    });
  });

  it('zeros relegate counts at the bottom level', () => {
    expect(normalizeDivisionLadder(3, { promoteCount: 2, relegateCount: 1 }, 3)).toEqual({
      ...defaultDivisionLadder(),
      promoteCount: 2,
      relegateCount: 0,
      repechageRelegateCount: 0,
    });
  });
});

describe('prepareDivisionCreate', () => {
  it('assigns next level, sortOrder, and normalized ladder', () => {
    const prepared = prepareDivisionCreate({
      tournament_id: 101,
      name: 'Div 2',
      slug: 'div-2',
      settings: {},
      active: true,
      ladder: { promoteCount: 1, relegateCount: 1, repechagePromoteCount: 0, repechageRelegateCount: 0, repechageMode: 'none' },
    }, [{ settings: { level: 1 } }, { settings: { level: 3 } }]);
    expect(prepared.settings).toEqual(expect.objectContaining({
      level: 4,
      sortOrder: 2,
      ladder: expect.objectContaining({ promoteCount: 1, relegateCount: 0 }),
      isDefault: false,
    }));
    expect(prepared).not.toHaveProperty('level');
    expect(prepared).not.toHaveProperty('ladder');
  });

  it('folds Nest field-parity extras into settings but keeps capacity as a column', () => {
    const prepared = prepareDivisionCreate({
      tournament_id: 101,
      name: 'Div A',
      slug: 'div-a',
      code: 'A',
      capacity: 16,
      parent_division_id: null,
      eligibility_policy_id: 202,
      rules: { maxRank: 1000 },
      settings: {},
      active: true,
    }, []);
    expect(prepared.settings).toEqual(expect.objectContaining({
      code: 'A',
      parent_division_id: null,
      eligibility_policy_id: 202,
      rules: { maxRank: 1000 },
    }));
    expect(prepared.settings).not.toHaveProperty('capacity');
    expect(prepared).not.toHaveProperty('code');
    expect(prepared).toHaveProperty('capacity', 16);
  });
});

describe('presentDivision', () => {
  it('projects Nest top-level fields from settings', () => {
    expect(presentDivision({
      id: 'd1',
      tournament_id: 't1',
      name: 'Open',
      slug: 'open',
      settings: {
        level: 2,
        sortOrder: 1,
        isDefault: false,
        code: 'OP',
        capacity: 32,
        ladder: { promoteCount: 2, relegateCount: 2 },
        rules: { note: 'x' },
      },
    })).toEqual(expect.objectContaining({
      level: 2,
      sortOrder: 1,
      code: 'OP',
      capacity: 32,
      isDefault: false,
      ladder: expect.objectContaining({ promoteCount: 2, relegateCount: 2 }),
      rules: { note: 'x' },
    }));
  });
});
