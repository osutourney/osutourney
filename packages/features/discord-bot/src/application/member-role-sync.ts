/**
 * Keeps the roles of the members of a server in step with the editions being run on it. It compares
 * what each member should have with what the bot gave them, so a registration, a screening, a ban,
 * a transfer or a change of staff all end up in Discord, however they were made.
 */
import { normalizeDiscordSetup } from '@osutourney/rules/discord-setup';
import { isEditionOver } from '@osutourney/rules/edition-status';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { teamDiscordRoleId } from './edition-role-sync.js';
import { DiscordUnavailableError } from './guild-service.js';

export type SyncEdition = { id: number; guildId: string; status: string; settings: unknown };

export type EditionMembers = {
  players: Array<{ user_id: number; status: string; team_id: number | null }>;
  teams: Array<{ id: number; captain_id: number | null; settings: unknown }>;
  staff: Array<{ user_id: number; roles: unknown }>;
};

export type MemberRoleSources = {
  /** Editions of tournaments that have a server, whatever their status. */
  guildEditions(): Promise<SyncEdition[]>;
  members(editionId: number): Promise<EditionMembers>;
  discordIds(userIds: number[]): Promise<Map<number, string>>;
};

export type MemberRoleRow = { user_id: number; roleIds: string[]; wantedIds: string[]; updatedAt: Date };

export type MemberRoleStore = {
  ofGuild(guildId: string): Promise<MemberRoleRow[]>;
  save(guildId: string, userId: number, values: { roleIds: string[]; wantedIds: string[] }): Promise<void>;
  remove(guildId: string, userId: number): Promise<void>;
};

export type MemberRoleGuild = {
  addMemberRole(guildId: string, discordUserId: string, roleId: string): Promise<boolean>;
  removeMemberRole(guildId: string, discordUserId: string, roleId: string): Promise<boolean>;
};

const OUT = new Set(['rejected', 'banned']);
const PASSED = new Set(['accepted', 'approved', 'screened', 'confirmed', 'active']);
/** A role Discord refused (a member who left the server, mostly) is asked again after this. */
const RETRY_REFUSED_MS = 60 * 60_000;
/** What the bot gave is given again after this: a moderator may have removed it, or the member rejoined. */
const REASSERT_MS = 6 * 60 * 60_000;
/** Discord allows few role changes a second in a server: the rest waits for the next run. */
const CHANGES_PER_GUILD = 60;
const TEAM_ROLES_PER_RUN = 10;

/** The automatic roles of the setup, by key, with the Discord role each one stands for. */
export function setupRoleIds(settings: unknown): Map<string, string> {
  const setup = readEditionSettings(settings).discordSetup;
  if (!setup || !Object.keys(setup).length) return new Map();
  return new Map((normalizeDiscordSetup(setup).roles ?? [])
    .flatMap((role) => (role.enabled && role.discordRoleId ? [[role.key, role.discordRoleId]] : [])));
}

/** What the members of one edition should have. */
export function wantedRoles(roleIds: ReadonlyMap<string, string>, members: EditionMembers): Map<number, Set<string>> {
  const wanted = new Map<number, Set<string>>();
  const give = (userId: number, id: string | null | undefined) => {
    if (!id) return;
    wanted.set(userId, (wanted.get(userId) ?? new Set()).add(id));
  };
  const teamRoles = new Map(members.teams.map((team) => [team.id, teamDiscordRoleId(team.settings)]));
  const out = new Set<number>();
  for (const player of members.players) {
    if (OUT.has(player.status)) {
      out.add(player.user_id);
      give(player.user_id, roleIds.get('disqualified'));
      continue;
    }
    if (player.status === 'withdrawn') continue;
    give(player.user_id, roleIds.get('player'));
    if (PASSED.has(player.status)) give(player.user_id, roleIds.get('screened'));
    if (player.team_id != null) give(player.user_id, teamRoles.get(player.team_id));
  }
  for (const team of members.teams) {
    if (team.captain_id == null || out.has(team.captain_id)) continue;
    give(team.captain_id, roleIds.get('captain'));
    give(team.captain_id, teamRoles.get(team.id));
  }
  for (const member of members.staff) {
    for (const key of Array.isArray(member.roles) ? member.roles : []) give(member.user_id, roleIds.get(String(key)));
  }
  return wanted;
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** Creates the role of a team that has none yet, such as one made before the setup was applied. */
async function addTeamRoles(members: EditionMembers, ensure: (teamId: number) => Promise<string | null>) {
  const sizes = new Map<number, number>();
  for (const player of members.players) {
    if (player.team_id != null && !OUT.has(player.status)) sizes.set(player.team_id, (sizes.get(player.team_id) ?? 0) + 1);
  }
  let created = 0;
  for (const team of members.teams) {
    if (teamDiscordRoleId(team.settings) || (sizes.get(team.id) ?? 0) < 2) continue;
    if (created >= TEAM_ROLES_PER_RUN) break;
    const id = await ensure(team.id);
    if (!id) break;
    team.settings = { discordRoleId: id };
    created += 1;
  }
}

export async function syncMemberRoles(
  sources: MemberRoleSources, store: MemberRoleStore, guild: MemberRoleGuild,
  options: { now?: Date; ensureTeamRole?: (teamId: number) => Promise<string | null> } = {},
): Promise<{ changes: number }> {
  const now = options.now ?? new Date();
  const byGuild = new Map<string, SyncEdition[]>();
  for (const edition of await sources.guildEditions()) {
    if (isEditionOver(edition.status)) continue;
    byGuild.set(edition.guildId, [...(byGuild.get(edition.guildId) ?? []), edition]);
  }
  let changes = 0;
  for (const [guildId, editions] of byGuild) {
    const wanted = new Map<number, Set<string>>();
    /** Only these are ever taken back: the roles of a finished edition stay with its people. */
    const managed = new Set<string>();
    for (const edition of editions) {
      const roleIds = setupRoleIds(edition.settings);
      const members = await sources.members(edition.id);
      // Only once the host has applied the setup: linking a server alone creates nothing.
      if (roleIds.size && options.ensureTeamRole) await addTeamRoles(members, options.ensureTeamRole);
      for (const id of roleIds.values()) managed.add(id);
      for (const team of members.teams) {
        const id = teamDiscordRoleId(team.settings);
        if (id) managed.add(id);
      }
      for (const [userId, ids] of wantedRoles(roleIds, members)) {
        wanted.set(userId, new Set([...(wanted.get(userId) ?? []), ...ids]));
      }
    }
    if (!managed.size) continue;

    const known = new Map((await store.ofGuild(guildId)).map((row) => [row.user_id, row]));
    // New members first, then whoever has waited longest, so the budget reaches everyone.
    const age = (userId: number) => known.get(userId)?.updatedAt.getTime() ?? 0;
    const userIds = [...new Set([...wanted.keys(), ...known.keys()])].sort((a, b) => age(a) - age(b));
    const discordIds = await sources.discordIds(userIds);
    let spent = 0;
    for (const userId of userIds) {
      if (spent >= CHANGES_PER_GUILD) break;
      const discordId = discordIds.get(userId);
      const row = known.get(userId);
      if (!discordId) continue;
      const target = [...(wanted.get(userId) ?? [])];
      const given = row?.roleIds ?? [];
      const stale = row !== undefined && now.getTime() - row.updatedAt.getTime() >= REASSERT_MS;
      const add = stale ? target : target.filter((id) => !given.includes(id));
      const drop = given.filter((id) => managed.has(id) && !target.includes(id));
      const refusedLately = row && same(row.wantedIds, target) && now.getTime() - row.updatedAt.getTime() < RETRY_REFUSED_MS;
      if ((!add.length && !drop.length) || refusedLately) continue;

      const held = new Set(given.filter((id) => managed.has(id)));
      try {
        for (const id of add) {
          spent += 1;
          if (await guild.addMemberRole(guildId, discordId, id)) held.add(id);
          else held.delete(id);
        }
        for (const id of drop) {
          spent += 1;
          if (await guild.removeMemberRole(guildId, discordId, id)) held.delete(id);
        }
      } catch (error) {
        if (!(error instanceof DiscordUnavailableError)) throw error;
        // Rate limited or down: keep what was done and leave this server for the next run.
        await store.save(guildId, userId, { roleIds: [...held], wantedIds: [] });
        break;
      }
      if (!held.size && !target.length) await store.remove(guildId, userId);
      else await store.save(guildId, userId, { roleIds: [...held], wantedIds: target });
    }
    changes += spent;
  }
  return { changes };
}
