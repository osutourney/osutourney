import { usersById } from './sources.js';
import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import type { CreateInviteDto } from '@osutourney/contracts';
import { type InviteResponse } from '@osutourney/contracts';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterCap } from '@osutourney/contracts/roster-draft';
import { noticeLanguage } from '@osutourney/contracts/tournament-language';
import { teamInvites, teams, type DbPair } from '@osutourney/database';
import { and, asc, eq, gt, isNull, or } from 'drizzle-orm';
import { RosterError, type TeamInviteNotice, type TeamInvite, isJoinRequest } from './roster-support.js';
import type { RosterTeams } from './roster-teams.js';
import type { PlayerRegistrar } from './player-registrar.js';

/** Invitations and join requests between teams and players. */
export class TeamInvites {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly inviteNotifier: ((notice: TeamInviteNotice) => Promise<void>) | null = null,
    private readonly teams: RosterTeams,
    private readonly registrar: PlayerRegistrar,
    private readonly sources: RosterSources,
  ) {}

  async createInvite(input: CreateInviteDto) {
    const [existing] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, input.team_id), eq(teamInvites.user_id, input.user_id))).limit(1);
    if (existing?.status === 'pending') return existing;
    const [invite] = existing
      ? await this.db.dbWrite.update(teamInvites).set({ ...input, status: 'pending', respondedAt: null, updatedAt: new Date() })
        .where(eq(teamInvites.id, existing.id)).returning()
      : await this.db.dbWrite.insert(teamInvites).values(input).returning();
    if (!invite) throw new RosterError('Invite could not be created');
    await this.audit({ action: 'invite.create', entityType: 'team_invite', entityId: String(invite.id), after: invite });
    return invite;
  }

  /**
   * Opens an invite, or a join request when the player is the one asking. When the other
   * side was already waiting for exactly this, both agree and the player joins at once.
   */
  async openInvite(input: { team_id: number; user_id: number; invited_by: number }) {
    const [existing] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, input.team_id), eq(teamInvites.user_id, input.user_id))).limit(1);
    if (existing?.status === 'pending' && isJoinRequest(existing) !== isJoinRequest(input)) {
      return this.completeInvite(existing, true);
    }
    const invite = await this.createInvite(input);
    if (!isJoinRequest(input) && existing?.status !== 'pending') await this.notifyInvite(invite);
    return invite;
  }

  private async notifyInvite(invite: TeamInvite) {
    if (!this.inviteNotifier) return;
    const [team] = await this.db.dbRead.select({ name: teams.name, edition_id: teams.edition_id })
      .from(teams).where(eq(teams.id, invite.team_id)).limit(1);
    const edition = team?.edition_id == null ? undefined : await this.sources.edition(team.edition_id);
    const tournament = edition && await this.sources.tournament(edition.tournament_id);
    const [user] = await this.sources.users([invite.user_id]);
    if (!team || !edition || !tournament || !user?.discordId) return;
    const row = {
      discord_id: user.discordId,
      teamName: team.name,
      edition_id: edition.id,
      editionName: edition.name,
      tournament_id: edition.tournament_id,
      settings: tournament.settings,
    };
    try {
      await this.inviteNotifier({
        user_id: invite.user_id,
        discord_id: row.discord_id,
        teamName: row.teamName,
        edition: { id: row.edition_id, name: row.editionName, tournament_id: row.tournament_id },
        language: noticeLanguage(row.settings),
      });
    } catch (error) {
      // The invite is already on the player's My team page: a failed DM must not undo it.
      console.warn(JSON.stringify({
        service: 'roster',
        level: 'warn',
        message: 'team invite notification failed',
        inviteId: invite.id,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  /** Captain invites one player by osu! id or username. */
  async invitePlayer(edition_id: number, captain_id: number, member: string) {
    const edition = await this.teams.assertPlayersFormTeams(edition_id);
    const team_id = (await this.teams.playerOf(edition_id, captain_id))?.team_id;
    if (team_id == null || (await this.teams.requireTeam(team_id)).captain_id !== captain_id) {
      throw new RosterError('Only the captain can invite players', 'FORBIDDEN');
    }
    const [user_id] = await this.registrar.resolveMemberUserIds([member.trim()], captain_id);
    if (user_id == null) throw new RosterError('You are already on the team', 'INVALID');
    await this.teams.assertWithoutTeam(edition_id, user_id);
    const cap = rosterCap(edition);
    if (await this.teams.rosterSize(team_id) >= cap) {
      throw new RosterError(`Team is full (${cap} players)`, 'TEAM_FULL');
    }
    return this.openInvite({ team_id, user_id, invited_by: captain_id });
  }

  /**
   * A player or captain answers a pending invite. The invited player accepts or rejects an
   * invite and the captain cancels it; for a join request it is the other way around.
   */
  async respondInvite(id: number, actor_id: number, response: InviteResponse) {
    const invite = await this.getPendingInvite(id);
    const team = await this.teams.requireTeam(invite.team_id);
    const isPlayer = invite.user_id === actor_id;
    const isCaptain = team.captain_id === actor_id;
    const [answers, withdraws] = isJoinRequest(invite) ? [isCaptain, isPlayer] : [isPlayer, isCaptain];
    if (response === 'cancel' ? !withdraws : !answers) {
      throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    }
    if (response !== 'accept') {
      return this.setInviteStatus(invite, response === 'cancel' ? 'cancelled' : 'rejected');
    }
    if (team.edition_id == null) {
      throw new RosterError('Standalone practice teams cannot accept competition invites', 'INVALID');
    }
    await this.teams.assertPlayersFormTeams(team.edition_id);
    return this.completeInvite(invite, true);
  }

  /** Pending invites a visitor can act on: received, plus those of the team they lead. */
  async listMyInvites(edition_id: number, user_id: number) {
    const mine = await this.teams.playerOf(edition_id, user_id);
    const edition = await this.sources.edition(edition_id);
    const open = edition?.status === 'registration'
      && normalizeTeamFormationMode(edition.teamFormationMode) === 'players';
    if (!edition || !open) return { canInvite: false, received: [], requests: [], sent: [] };

    const invites = await this.db.dbRead.select({
      id: teamInvites.id,
      user_id: teamInvites.user_id,
      invited_by: teamInvites.invited_by,
      team_id: teams.id,
      teamName: teams.name,
      teamLogoUrl: teams.logoUrl,
      captain_id: teams.captain_id,
    }).from(teamInvites)
      .innerJoin(teams, eq(teamInvites.team_id, teams.id))
      .where(and(
        eq(teams.edition_id, edition_id),
        eq(teamInvites.status, 'pending'),
        or(isNull(teamInvites.expiresAt), gt(teamInvites.expiresAt, new Date())),
        or(eq(teamInvites.user_id, user_id), eq(teams.captain_id, user_id)),
      ))
      .orderBy(asc(teamInvites.createdAt));
    const people = await usersById(this.sources, invites.map((invite) => invite.user_id));
    const rows = invites.flatMap((invite) => {
      const user = people.get(invite.user_id);
      return user ? [{ ...invite, username: user.username, avatarUrl: user.avatarUrl }] : [];
    });
    const team = mine?.team_id != null ? await this.teams.getTeam(mine.team_id) : null;
    const leads = team?.captain_id === user_id;
    const ofTeam = rows.filter((row) => leads && row.team_id === team?.id);
    return {
      canInvite: leads && await this.teams.rosterSize(team!.id) < rosterCap(edition),
      received: mine?.team_id == null ? rows.filter((row) => row.user_id === user_id && !isJoinRequest(row)) : [],
      requests: ofTeam.filter(isJoinRequest),
      sent: ofTeam.filter((row) => !isJoinRequest(row)),
    };
  }

  async acceptInvite(id: number, user_id?: number) {
    const invite = await this.getPendingInvite(id);
    if (user_id && invite.user_id !== user_id) throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    return this.completeInvite(invite, false);
  }

  /** `register`: the player agreed themselves, so accepting also signs them up. */
  private async completeInvite(invite: TeamInvite, register: boolean) {
    if (invite.expiresAt && invite.expiresAt <= new Date()) throw new RosterError('Invite has expired', 'EXPIRED');
    const team = await this.teams.requireTeam(invite.team_id);
    if (team.edition_id == null) {
      throw new RosterError('Standalone practice teams cannot accept competition invites', 'INVALID');
    }
    let player = await this.teams.playerOf(team.edition_id, invite.user_id);
    if (player?.team_id != null && player.team_id !== team.id) {
      throw new RosterError('That player already belongs to a team', 'DUPLICATE');
    }
    if (!player) {
      if (!register) throw new RosterError('Invited user is not registered', 'NOT_FOUND');
      player = await this.registrar.registerPlayer(team.edition_id, invite.user_id);
    }
    await this.teams.assignToTeam(player.id, team.id, false, { onlyIfFree: true });
    return this.setInviteStatus(invite, 'accepted');
  }

  async rejectInvite(id: number, user_id?: number) {
    const invite = await this.getPendingInvite(id);
    if (user_id && invite.user_id !== user_id) throw new RosterError('Invite belongs to another user', 'FORBIDDEN');
    return this.setInviteStatus(invite, 'rejected');
  }

  async cancelInvite(id: number) {
    const invite = await this.getPendingInvite(id);
    return this.setInviteStatus(invite, 'cancelled');
  }

  listInvites(team_id: number) {
    return this.db.dbRead.select().from(teamInvites).where(eq(teamInvites.team_id, team_id))
      .orderBy(asc(teamInvites.createdAt));
  }

  private async getPendingInvite(id: number) {
    const [invite] = await this.db.dbRead.select().from(teamInvites).where(eq(teamInvites.id, id)).limit(1);
    if (!invite) throw new RosterError('Invite not found', 'NOT_FOUND');
    if (invite.status !== 'pending') throw new RosterError('Invite is no longer pending', 'INVALID_STATE');
    return invite;
  }

  private async setInviteStatus(invite: typeof teamInvites.$inferSelect, status: string) {
    const [updated] = await this.db.dbWrite.update(teamInvites)
      .set({ status, respondedAt: new Date(), updatedAt: new Date() }).where(eq(teamInvites.id, invite.id)).returning();
    await this.audit({ action: `invite.${status}`, entityType: 'team_invite', entityId: String(invite.id), before: invite, after: updated });
    return updated;
  }
}
