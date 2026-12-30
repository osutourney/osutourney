import { describe, expect, it } from 'vitest';
import { satisfiesLevel, teamAccessLevel, type TeamAccessContext } from './team-access.js';

const base: TeamAccessContext = {
  teamId: 1, editionId: 2, captainId: 10, actorIsPlayer: false, actorIsEditor: false, workspaceSettings: {},
};

describe('teamAccessLevel', () => {
  it('makes the team captain a captain', () => {
    expect(teamAccessLevel(base, 10)).toBe('captain');
  });
  it('treats workspace owner and captain_user_id as captain (standalone workspaces)', () => {
    expect(teamAccessLevel({ ...base, captainId: null, workspaceSettings: { owner_user_id: 5 } }, 5)).toBe('captain');
    expect(teamAccessLevel({ ...base, workspaceSettings: { captain_user_id: '6' } }, 6)).toBe('captain');
  });
  it('treats players of the team and listed workspace members as members', () => {
    expect(teamAccessLevel({ ...base, actorIsPlayer: true }, 11)).toBe('member');
    expect(teamAccessLevel({ ...base, workspaceSettings: { members: [12] } }, 12)).toBe('member');
    expect(teamAccessLevel({ ...base, workspaceSettings: { member_user_ids: ['13'] } }, 13)).toBe('member');
  });
  it('puts an editor between the members and the captain', () => {
    const editor = { ...base, actorIsPlayer: true, actorIsEditor: true };
    expect(teamAccessLevel(editor, 11)).toBe('editor');
    expect(teamAccessLevel(editor, 10)).toBe('captain');
    expect(satisfiesLevel('editor', 'member')).toBe(true);
    expect(satisfiesLevel('member', 'editor')).toBe(false);
    expect(satisfiesLevel('editor', 'captain')).toBe(false);
  });
  it('gives strangers nothing', () => {
    expect(teamAccessLevel(base, 99)).toBe('none');
    expect(teamAccessLevel({ ...base, captainId: null }, 99)).toBe('none');
  });
});

describe('satisfiesLevel', () => {
  it('orders none < member < captain', () => {
    expect(satisfiesLevel('captain', 'member')).toBe(true);
    expect(satisfiesLevel('member', 'captain')).toBe(false);
    expect(satisfiesLevel('none', 'member')).toBe(false);
  });
});
