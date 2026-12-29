import { rosterCap } from '@osutourney/contracts/roster-draft';
import { rosterMin } from '@osutourney/contracts/roster-rules';
import { editions, players, teams, users, type DbPair } from '@osutourney/database';
import { eq } from 'drizzle-orm';
import { asJson, RosterError } from './roster-support.js';
import type { RosterTeams } from './roster-teams.js';
import type { PlayerRegistrar } from './player-registrar.js';
import type { TeamInvites } from './team-invites.js';

/** What players do on their own: sign up and create their team. */
export class SelfRegistration {
  constructor(
    private readonly db: DbPair,
    private readonly teams: RosterTeams,
    private readonly registrar: PlayerRegistrar,
    private readonly invites: TeamInvites,
  ) {}

  /**
   * Public portal self-registration. With `teamId` it also asks that team's captain to join
   * (player-formed editions only). For `teamSize === 1`, creates a solo team from the
   * player's osu! profile (name / avatar / cover).
   */
  async selfRegisterPlayer(
    edition_id: number,
    user_id: number,
    extras: { teamId?: number; country?: string | null; timezone?: string | null } = {},
  ) {
    if (extras.teamId != null) {
      const team = await this.teams.requireTeam(extras.teamId);
      if (team.edition_id !== edition_id) {
        throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
      }
      await this.teams.assertPlayersFormTeams(edition_id);
    }
    const player = await this.registrar.registerPlayer(edition_id, user_id, {
      country: extras.country,
      timezone: extras.timezone,
    });
    if (extras.teamId != null) {
      await this.invites.openInvite({ team_id: extras.teamId, user_id, invited_by: user_id });
      return player;
    }

    const [edition] = await this.db.dbRead.select({
      teamSize: editions.teamSize,
    }).from(editions).where(eq(editions.id, edition_id)).limit(1);
    if ((edition?.teamSize ?? 0) === 1) {
      await this.ensureSoloTeamFromOsu(edition_id, user_id, player.id);
      const [fresh] = await this.db.dbRead.select().from(players).where(eq(players.id, player.id)).limit(1);
      return fresh ?? player;
    }
    return player;
  }

  /** Individual editions: one player → one team named after their osu! profile. */
  private async ensureSoloTeamFromOsu(edition_id: number, user_id: number, player_id: number) {
    const [player] = await this.db.dbRead.select().from(players).where(eq(players.id, player_id)).limit(1);
    if (!player || player.team_id != null) return player;

    const [user] = await this.db.dbRead.select().from(users).where(eq(users.id, user_id)).limit(1);
    const profile = asJson(player.profile);
    const osuIdentity = asJson(asJson(user?.profile).osuIdentity);
    const osuName =
      (typeof profile.osuUsername === 'string' && profile.osuUsername.trim()) ||
      (typeof osuIdentity.username === 'string' && osuIdentity.username.trim()) ||
      user?.username ||
      `Player ${user_id}`;
    const logoUrl =
      (typeof osuIdentity.avatarUrl === 'string' && osuIdentity.avatarUrl) ||
      user?.avatarUrl ||
      null;
    const banner =
      (typeof profile.coverUrl === 'string' && profile.coverUrl) ||
      (typeof osuIdentity.coverUrl === 'string' && osuIdentity.coverUrl) ||
      null;
    const countries = player.country ? [player.country] : [];

    const team = await this.teams.createTeam({
      edition_id,
      name: osuName.slice(0, 96),
      logoUrl,
      captain_id: user_id,
      source: 'player',
      status: 'active',
      averageRank: player.rank ?? undefined,
      countries,
      settings: banner ? { banner } : {},
    });
    return this.teams.assignToTeam(player_id, team.id, false);
  }

  /** Public portal: create a team, become captain and invite the members (player-formed editions). */
  async selfCreateTeam(
    edition_id: number,
    user_id: number,
    input: {
      name: string
      logoUrl?: string | null
      icon?: string | null
      banner?: string | null
      bannerUrl?: string | null
      memberOsuIds?: string[]
      memberNames?: string[]
    },
  ) {
    const edition = await this.teams.assertPlayersFormTeams(edition_id);
    if (edition.teamSize <= 1) {
      throw new RosterError('Use player registration for individual editions', 'INVALID');
    }

    const memberKeys = [
      ...new Set([
        ...(input.memberOsuIds ?? []).map((value) => value.trim()).filter(Boolean),
        ...(input.memberNames ?? []).map((value) => value.trim()).filter(Boolean),
      ]),
    ];
    const cap = rosterCap(edition);
    const totalSize = 1 + memberKeys.length;
    const min = rosterMin(edition);
    if (totalSize < min) {
      throw new RosterError(
        `Team needs at least ${min} members (including captain)`,
        'INVALID',
      );
    }
    if (totalSize > cap) {
      throw new RosterError(
        `Team can have at most ${cap} members (including captain)`,
        'INVALID',
      );
    }

    let player = await this.teams.playerOf(edition_id, user_id);
    if (player?.team_id != null) {
      throw new RosterError('You already belong to a team', 'DUPLICATE');
    }
    // Every member is checked before anything is written: a bad name leaves no half-made team.
    const memberUserIds = await this.registrar.resolveMemberUserIds(memberKeys, user_id);
    for (const memberUserId of memberUserIds) await this.teams.assertWithoutTeam(edition_id, memberUserId);
    player ??= await this.registrar.registerPlayer(edition_id, user_id);
    const banner = input.banner ?? input.bannerUrl ?? null;

    const team = await this.teams.createTeam({
      edition_id,
      name: input.name,
      logoUrl: input.logoUrl,
      icon: input.icon,
      captain_id: user_id,
      source: 'player',
      status: 'active',
      settings: banner ? { banner } : {},
    });
    try {
      await this.teams.assignToTeam(player.id, team.id, false, { onlyIfFree: true });
    } catch (error) {
      // A second request took the player first: no team is left without its captain.
      await this.teams.deleteTeam(team.id);
      throw error;
    }

    for (const memberUserId of memberUserIds) {
      await this.invites.openInvite({ team_id: team.id, user_id: memberUserId, invited_by: user_id });
    }
    return team;
  }
}
