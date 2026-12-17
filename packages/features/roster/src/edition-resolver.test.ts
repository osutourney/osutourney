import { describe, expect, it } from 'vitest';
import {
  explicitEditionRef,
  resourceKindFromRoute,
  resourceRefFromRequest,
} from './edition-resolver.js';

describe('explicitEditionRef', () => {
  it('reads numeric body and query edition ids', () => {
    expect(explicitEditionRef({ body: { edition_id: 12 } })).toEqual({
      provided: true, invalid: false, editionId: 12,
    });
    expect(explicitEditionRef({ query: { editionId: '7' } })).toEqual({
      provided: true, invalid: false, editionId: 7,
    });
  });

  it('rejects conflicting explicit values instead of letting one shadow the other', () => {
    expect(explicitEditionRef({
      params: { edition_id: '7' },
      body: { edition_id: 8 },
    })).toEqual({ provided: true, invalid: true });
  });

  it('never treats a generic id as an edition reference', () => {
    expect(explicitEditionRef({ params: { id: '7' }, body: { id: 12 } })).toEqual({
      provided: false, invalid: false,
    });
  });
});

describe('resourceKindFromRoute', () => {
  it('classifies plain resource routes', () => {
    expect(resourceKindFromRoute('/editions/:id')).toBe('edition');
    expect(resourceKindFromRoute('/phases/:id')).toBe('phase');
    expect(resourceKindFromRoute('/eligibility-policies/:id')).toBe('eligibilityPolicy');
    expect(resourceKindFromRoute('/dashboard/competition/lobbies/:id')).toBe('lobby');
    expect(resourceKindFromRoute('/dashboard/tournaments/:id')).toBe('tournament');
    expect(resourceKindFromRoute('/dashboard/guilds/:guildId/audit-logs')).toBe('guild');
    expect(resourceKindFromRoute('/dashboard/divisions/:id')).toBe('division');
    expect(resourceKindFromRoute('/dashboard/divisions/:id(\\d+)')).toBe('division');
    expect(resourceKindFromRoute('/dashboard/divisions/by-edition/:id')).toBe('edition');
    expect(resourceKindFromRoute('/dashboard/divisions/by-tournament/:id')).toBe('tournament');
    expect(resourceKindFromRoute('/dashboard/editions/:editionId/divisions')).toBe('edition');
    expect(resourceKindFromRoute('/dashboard/editions/:editionId/divisions/:id/assert-owned')).toBe('division');
    expect(resourceKindFromRoute('/dashboard/divisions/pool')).toBe('division');
    expect(resourceKindFromRoute('/dashboard/divisions/recommendations')).toBe('division');
    expect(resourceKindFromRoute('/dashboard/divisions/start/:id')).toBe('division');
  });

  it('resolves assignment lifecycle routes without treating static segments as ids', () => {
    expect(resourceRefFromRequest({
      query: { edition_id: '7' },
      route: { path: '/dashboard/divisions/pool' },
    })).toEqual({ invalid: false });
    expect(resourceRefFromRequest({
      params: { id: '42' },
      body: { edition_id: 7 },
      route: { path: '/dashboard/divisions/start/:id' },
    })).toEqual({ ref: { kind: 'division', id: 42 }, invalid: false });
  });

  it('does not classify external or token-based routes as edition resources', () => {
    expect(resourceKindFromRoute('/mappools/osu/beatmaps/:id')).toBeUndefined();
    expect(resourceKindFromRoute('/site/reveals/present/:token')).toBeUndefined();
  });
});

describe('resourceRefFromRequest', () => {
  it('uses the route pattern for generic :id values', () => {
    expect(resourceRefFromRequest({
      params: { id: '42' },
      route: { path: '/dashboard/competition/lobbies/:id' },
    })).toEqual({ ref: { kind: 'lobby', id: 42 }, invalid: false });
  });

  it('accepts numeric resource ids in the body', () => {
    expect(resourceRefFromRequest({ body: { team_id: 5 } })).toEqual({
      ref: { kind: 'team', id: 5 }, invalid: false,
    });
  });

  it('resolves tournament and division refs for scoped dashboard reads', () => {
    expect(resourceRefFromRequest({ query: { tournamentId: '7' } })).toEqual({
      ref: { kind: 'tournament', id: 7 }, invalid: false,
    });
    expect(resourceRefFromRequest({ body: { tournament_id: 8 } })).toEqual({
      ref: { kind: 'tournament', id: 8 }, invalid: false,
    });
    expect(resourceRefFromRequest({ query: { division_id: '9' } })).toEqual({
      ref: { kind: 'division', id: 9 }, invalid: false,
    });
    expect(resourceRefFromRequest({
      params: { editionId: '7', id: '9' },
      route: { path: '/dashboard/editions/:editionId/divisions/:id/assert-owned' },
    })).toEqual({ ref: { kind: 'division', id: 9 }, invalid: false });
  });

  it('preserves Discord guild ids as strings', () => {
    const guildId = '123456789012345678';
    expect(resourceRefFromRequest({
      params: { guildId },
      route: { path: '/dashboard/guilds/:guildId/audit-logs' },
    })).toEqual({ ref: { kind: 'guild', id: guildId }, invalid: false });
  });

  it('uses :editionId on edition routes before query roundId', () => {
    expect(resourceRefFromRequest({
      params: { editionId: '7' },
      query: { roundId: '12' },
      route: { path: '/dashboard/stats/editions/:editionId/qualifier-seeds' },
    })).toEqual({ ref: { kind: 'edition', id: 7 }, invalid: false });
  });
});
