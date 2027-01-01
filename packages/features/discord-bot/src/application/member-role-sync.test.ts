import { describe, expect, it, vi } from 'vitest';
import { DiscordUnavailableError } from './guild-service.js';
import { syncMemberRoles, wantedRoles, type EditionMembers, type MemberRoleRow } from './member-role-sync.js';

const role = (key: string, id: string) => ({ key, name: key, enabled: true, discordRoleId: id });
const settings = {
  discordSetup: {
    roles: [role('player', 'P'), role('screened', 'S'), role('captain', 'C'), role('disqualified', 'D'), role('referee', 'R')],
  },
};
const members: EditionMembers = {
  players: [
    { user_id: 1, status: 'accepted', team_id: 10 },
    { user_id: 2, status: 'rejected', team_id: 10 },
    { user_id: 3, status: 'registered', team_id: null },
  ],
  teams: [{ id: 10, captain_id: 1, settings: { discordRoleId: 'T' } }],
  staff: [{ user_id: 3, roles: ['referee'] }],
};

function setup(rows: MemberRoleRow[] = [], staff = members) {
  const store = { ofGuild: async () => rows, save: vi.fn(), remove: vi.fn() };
  const guild = { addMemberRole: vi.fn(async () => true), removeMemberRole: vi.fn(async () => true) };
  const sources = {
    guildEditions: async () => [{ id: 1, guildId: 'g', status: 'active', settings }],
    members: async () => staff,
    discordIds: async (ids: number[]) => new Map(ids.map((id) => [id, `d${id}`])),
  };
  return { store, guild, run: () => syncMemberRoles(sources, store, guild) };
}

describe('wantedRoles', () => {
  it('follows screening, team, captaincy and staff roles', () => {
    const wanted = wantedRoles(new Map([['player', 'P'], ['screened', 'S'], ['captain', 'C'], ['disqualified', 'D'], ['referee', 'R']]), members);
    expect([...wanted.get(1)!].sort()).toEqual(['C', 'P', 'S', 'T']);
    expect([...wanted.get(2)!]).toEqual(['D']);
    expect([...wanted.get(3)!].sort()).toEqual(['P', 'R']);
  });
});

describe('syncMemberRoles', () => {
  it('takes back only roles it gave that the member no longer should have', async () => {
    const { run, guild, store } = setup([{ user_id: 2, roleIds: ['P', 'T', 'old-edition'], wantedIds: [], updatedAt: new Date(0) }]);
    await run();
    expect(guild.removeMemberRole.mock.calls).toEqual([['g', 'd2', 'P'], ['g', 'd2', 'T']]);
    expect(guild.addMemberRole).toHaveBeenCalledWith('g', 'd2', 'D');
    expect(store.save).toHaveBeenCalledWith('g', 2, { roleIds: ['D'], wantedIds: ['D'] });
  });

  it('gives again, now and then, a role it had already given', async () => {
    const one = { players: [{ user_id: 1, status: 'registered', team_id: null }], teams: [], staff: [] };
    const recent = setup([{ user_id: 1, roleIds: ['P'], wantedIds: ['P'], updatedAt: new Date() }], one);
    await recent.run();
    expect(recent.guild.addMemberRole).not.toHaveBeenCalled();

    const old = setup([{ user_id: 1, roleIds: ['P'], wantedIds: ['P'], updatedAt: new Date(0) }], one);
    await old.run();
    expect(old.guild.addMemberRole).toHaveBeenCalledWith('g', 'd1', 'P');
    expect(old.store.save).toHaveBeenCalledWith('g', 1, { roleIds: ['P'], wantedIds: ['P'] });
  });

  it('keeps going with other servers when one is rate limited', async () => {
    const one = { players: [{ user_id: 1, status: 'registered', team_id: null }], teams: [], staff: [] };
    const addMemberRole = vi.fn(async (guildId: string) => {
      if (guildId === 'busy') throw new DiscordUnavailableError('429');
      return true;
    });
    await syncMemberRoles({
      guildEditions: async () => ['busy', 'calm'].map((guildId, i) => ({ id: i + 1, guildId, status: 'active', settings })),
      members: async () => one,
      discordIds: async (ids: number[]) => new Map(ids.map((id) => [id, `d${id}`])),
    }, { ofGuild: async () => [], save: vi.fn(), remove: vi.fn() }, { addMemberRole, removeMemberRole: vi.fn() });
    expect(addMemberRole).toHaveBeenCalledWith('calm', 'd1', 'P');
  });

  it('does not ask again right away for a role Discord refused', async () => {
    const one = { players: [{ user_id: 1, status: 'registered', team_id: null }], teams: [], staff: [] };
    const { run, guild } = setup([{ user_id: 1, roleIds: [], wantedIds: ['P'], updatedAt: new Date() }], one);
    await run();
    expect(guild.addMemberRole).not.toHaveBeenCalled();
  });
});
