import { describe, expect, it, vi } from 'vitest';
import {
  applyPendingQualifierAdvancements,
  shouldAutoApplyAdvancement,
} from './apply-qualifier-advancement.js';

const bracketId = 7;
const teamA = 11;
const editionId = 3;

describe('applyPendingQualifierAdvancements', () => {
  it('applies ready lobby, skips delay/staff-only/already-applied, collects errors', async () => {
    const ended = new Date('2026-01-01T00:00:00.000Z');
    const now = new Date('2026-01-01T02:00:00.000Z');

    const ready = {
      id: 1,
      status: 'finished',
      endedAt: ended,
      edition_id: editionId,
      settings: {
        advanced_team_ids: [teamA],
        standings: [{ teamId: teamA, rank: 1 }],
        advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 3600 },
        advancement_target: { bracket_id: bracketId },
      },
    };
    const delayed = {
      id: 2,
      status: 'finished',
      endedAt: new Date('2026-01-01T01:30:00.000Z'),
      settings: {
        advanced_team_ids: [teamA],
        advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 3600 },
        advancement_target: { bracket_id: bracketId },
      },
    };
    const immediate = {
      id: 3,
      status: 'finished',
      endedAt: ended,
      settings: {
        advanced_team_ids: [teamA],
        standings: [{ teamId: teamA, rank: 1 }],
        advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 0 },
        advancement_target: { bracket_id: bracketId },
      },
    };
    const already = {
      id: 4,
      status: 'finished',
      endedAt: ended,
      settings: {
        advanced_team_ids: [teamA],
        advancement_applied_at: '2026-01-01T00:30:00.000Z',
        advancement: { type: 'top_n', topN: 1 },
        advancement_target: { bracket_id: bracketId },
      },
    };
    const missingBracket = {
      id: 5,
      status: 'finished',
      endedAt: ended,
      edition_id: editionId,
      settings: {
        advanced_team_ids: [teamA],
        standings: [{ teamId: teamA, rank: 1 }],
        advancement: { type: 'top_n', topN: 1, autoApplyAfterSec: 10 },
        // no advancement_target / bracketId → apply throws
      },
    };

    const allLobbies = [ready, delayed, immediate, already, missingBracket];
    expect(shouldAutoApplyAdvancement(ready, now)).toBe(true);
    expect(shouldAutoApplyAdvancement(delayed, now)).toBe(false);
    expect(shouldAutoApplyAdvancement(immediate, now)).toBe(true);
    expect(shouldAutoApplyAdvancement(already, now)).toBe(false);
    expect(shouldAutoApplyAdvancement(missingBracket, now)).toBe(true);

    const competition = {
      listLobbiesPendingAdvancement: vi.fn().mockResolvedValue(allLobbies),
      getLobby: vi.fn(async (id: number) => allLobbies.find((l) => l.id === id)),
      patchLobbySettings: vi.fn(async (id: number, values: Record<string, unknown>) => {
        const row = allLobbies.find((l) => l.id === id)!;
        Object.assign(row.settings, values);
        return row;
      }),
    };

    const brackets = {
      get: vi.fn().mockResolvedValue({ id: bracketId }),
      listNodesByBracket: vi.fn().mockResolvedValue([{ id: 9, index: 0, state: {} }]),
      updateNodeState: vi.fn(async (id: number, state: Record<string, unknown>) => ({ id, state })),
    };

    const audit = vi.fn();
    const result = await applyPendingQualifierAdvancements(
      competition as never,
      brackets as never,
      audit,
      now,
    );

    expect(result.applied).toContain(String(ready.id));
    expect(result.applied).toContain(String(immediate.id));
    expect(result.applied).not.toContain(String(delayed.id));
    expect(result.errors.some((e) => e.lobbyId === missingBracket.id)).toBe(true);
    expect(result.skipped).toBeGreaterThanOrEqual(2);
  });
});
