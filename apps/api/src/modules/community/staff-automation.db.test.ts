/** Staff notices and member roles rest on real queries over lobbies and rosters. Opt in with TEST_DATABASE_URL. */
import { createCommunityStore, StaffShiftService, sweepShifts, type ShiftNotice } from '@osutourney/community';
import { createDb } from '@osutourney/database';
import { lobbies } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { createMemberRoleStore, syncMemberRoles } from '@osutourney/discord-bot';
import { memberRoleSources, shiftSources } from '@osutourney/wiring';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('staff automation (real Postgres)', () => {
  it('asks staff about a new time, fills a released place and follows the roster with roles', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users, discord_member_roles restart identity cascade`);
    await db.insert(users).values(['host', 'ref', 'backup', 'player'].map((name) => ({ discordId: name, username: name })));
    await db.insert(tournaments).values({ main_guild_id: 'g', name: 'Cup', shortName: 'CUP' });
    const role = (key: string) => ({ key, name: key, enabled: true, discordRoleId: `role-${key}` });
    await db.insert(editions).values({
      tournament_id: 1, index: 1, name: 'One', status: 'active',
      settings: { discordSetup: {
        roles: [role('player'), role('disqualified'), role('referee'), role('host')],
        channels: [{ key: 'staff_announcements', name: 'staff', enabled: true, discordChannelId: 'c' }],
      } },
    });
    await db.insert(teams).values({ edition_id: 1, name: 'Red' });
    await db.insert(players).values({ edition_id: 1, user_id: 4 });
    await db.insert(staffMembers).values([
      { edition_id: 1, user_id: 1, roles: ['host'] }, { edition_id: 1, user_id: 2, roles: ['referee'] },
    ]);
    const now = new Date();
    const later = new Date(now.getTime() + 48 * 60 * 60_000);
    await db.insert(lobbies).values({ edition_id: 1, name: 'Q1', scheduledAt: later, settings: { referee_ids: [2], referee_id: 2 } });

    const store = createCommunityStore({ dbRead: db, dbWrite: db });
    const sources = shiftSources(db);
    const sent: ShiftNotice[] = [];
    const sweep = async () => {
      sent.length = 0;
      await sweepShifts(store, sources, async (notice) => { sent.push(notice); });
      return sent.map((notice) => `${notice.kind} ${notice.channel}`);
    };
    expect(await sweep()).toEqual([]);
    await db.update(lobbies).set({ scheduledAt: new Date(later.getTime() + 60_000) }).where(eq(lobbies.id, 1));
    expect(await sweep()).toEqual(['moved dm:ref']);

    const service = new StaffShiftService(store, sources);
    const shiftId = sent[0]!.shiftId;
    expect((await service.answer(shiftId, 2, false)).result).toBe('released');
    expect(await sweep()).toEqual(['vacancy channel:c']);
    expect((await service.take(shiftId, 3)).result).toBe('taken');
    expect((await service.take(shiftId, 1)).result).toBe('gone');
    expect(await sweep()).toEqual(['covered dm:host']);
    const [lobby] = await db.select().from(lobbies);
    expect(lobby!.settings).toMatchObject({ referee_ids: [3] });

    const guild = { addMemberRole: vi.fn(async () => true), removeMemberRole: vi.fn(async () => true) };
    const sync = () => syncMemberRoles(memberRoleSources({ dbRead: db, dbWrite: db }), createMemberRoleStore(db), guild);
    await sync();
    expect(guild.addMemberRole).toHaveBeenCalledWith('g', 'player', 'role-player');
    await db.update(players).set({ status: 'rejected' }).where(eq(players.id, 1));
    await sync();
    expect(guild.removeMemberRole).toHaveBeenCalledWith('g', 'player', 'role-player');
    expect(guild.addMemberRole).toHaveBeenCalledWith('g', 'player', 'role-disqualified');
  });
});
