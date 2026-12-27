import { describe, expect, it } from 'vitest';
import {
  distinctRoles, FREE_AGENT, NO_DIVISION, parseIdList, playerListFilter, staffListFilter, teamListFilter, withTeamName,
} from './roster-list-filters.js';

describe('player filter', () => {
  const row = { status: 'active', division_id: 3, team_id: null };
  it('matches free agents and no-division sentinels', () => {
    expect(playerListFilter(row, { team: FREE_AGENT })).toBe(true);
    expect(playerListFilter({ ...row, team_id: 1 }, { team: FREE_AGENT })).toBe(false);
    expect(playerListFilter(row, { division: NO_DIVISION })).toBe(false);
    expect(playerListFilter({ ...row, division_id: null }, { division: NO_DIVISION })).toBe(true);
  });
  it('matches by concrete ids and status', () => {
    expect(playerListFilter({ ...row, team_id: 7 }, { team: '7', division: '3', status: 'active' })).toBe(true);
    expect(playerListFilter(row, { status: 'banned' })).toBe(false);
  });
});

describe('team filter', () => {
  it('ignores team params and filters division', () => {
    expect(teamListFilter({ division_id: 2 }, { division: '2', team: 'x' })).toBe(true);
    expect(teamListFilter({ division_id: 2 }, { division: NO_DIVISION })).toBe(false);
  });
});

describe('staff filter', () => {
  it('treats missing active as active', () => {
    expect(staffListFilter({ roles: ['ref'] }, { status: 'active' })).toBe(true);
    expect(staffListFilter({ active: false }, { status: 'active' })).toBe(false);
    expect(staffListFilter({ active: false }, { status: 'inactive' })).toBe(true);
    expect(staffListFilter({ roles: ['ref'] }, { role: 'mappooler' })).toBe(false);
  });
  it('lists distinct sorted roles', () => {
    expect(distinctRoles([{ roles: ['b', 'a'] }, { roles: ['a'] }, {}])).toEqual(['a', 'b']);
  });
});

describe('helpers', () => {
  it('adds team names', () => {
    expect(withTeamName([{ team_id: 1 }, { team_id: null }], [{ id: 1, name: 'T' }]))
      .toEqual([{ team_id: 1, team_name: 'T' }, { team_id: null, team_name: null }]);
  });
  it('parses id lists', () => {
    expect(parseIdList(' 1, 2,,')).toEqual(['1', '2']);
    expect(parseIdList(undefined)).toEqual([]);
  });
});
