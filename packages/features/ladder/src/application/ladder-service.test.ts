import { describe, expect, it, vi } from 'vitest';
import { LadderService } from './ladder-service.js';
import type { LadderStore } from '../stores.js';

type TeamRow = { edition_id: number };

function serviceFor(team: TeamRow | null, divisionEdition = 1) {
  return new LadderService({} as LadderStore, vi.fn(async () => {}), {
    readTeam: async () => (team ? { id: 2, franchise_id: null, name: 'A', logoUrl: null, ...team } : undefined),
    listTeams: async () => [],
    readEdition: async () => undefined,
    listActiveDivisions: async () => [],
    readDivision: async () => ({ edition_id: divisionEdition }),
  });
}

const input = {
  edition_id: 1,
  team_id: 2,
  division_id: 3,
  position: null,
  points: 0,
};

describe('LadderService', () => {
  it('rejects a placement for a missing team', async () => {
    await expect(serviceFor(null).upsertPlacement(input))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects a placement for a team in another edition', async () => {
    await expect(serviceFor({ edition_id: 99 }).upsertPlacement(input))
      .rejects.toMatchObject({ code: 'EDITION_MISMATCH' });
  });

  it('rejects a division of another edition', async () => {
    await expect(serviceFor({ edition_id: 1 }, 99).upsertPlacement(input))
      .rejects.toMatchObject({ code: 'EDITION_MISMATCH' });
  });
});
