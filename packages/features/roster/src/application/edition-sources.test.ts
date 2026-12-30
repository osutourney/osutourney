import { createRosterStore } from '../infrastructure/store.js';
import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import { EditionResolverService, type EditionSources } from './edition-resolver.js';

function resolverWith(sources: Partial<EditionSources>) {
  return new EditionResolverService(createRosterStore({ dbRead: {}, dbWrite: {} } as unknown as DbPair), sources as EditionSources);
}

describe('edition of a resource another module owns', () => {
  it('takes the edition of the division, and the one of the phase for legacy rows', async () => {
    const editionOfPhase = vi.fn(async () => 9);
    const resolver = resolverWith({
      locate: async (kind) => (kind === 'round' ? { divisionId: 2, phaseId: 3 } : { divisionId: null, phaseId: 3 }),
      editionOfDivision: async () => 4,
      editionOfPhase,
    });

    expect(await resolver.resolveResource('round', 1)).toBe(4);
    expect(editionOfPhase).not.toHaveBeenCalled();
    expect(await resolver.resolveResource('bracket', 1)).toBe(9);
  });

  it('is null for an id nobody has', async () => {
    const resolver = resolverWith({ locate: async () => undefined });
    expect(await resolver.resolveResource('lobby', 1)).toBeNull();
  });
});
