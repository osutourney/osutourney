import type { RosterStore } from '../stores.js';
import { usersById } from '../sources.js';
import type { RosterSources } from '../sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import type { CreateInviteDto } from '@osutourney/contracts';
import { type InviteResponse } from '@osutourney/contracts';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterCap } from '@osutourney/rules/roster-draft';
import { noticeLanguage } from '@osutourney/rules/tournament-language';
import { RosterError, type TeamInviteNotice, type TeamInvite, isJoinRequest } from '../roster-support.js';
import type { RosterTeams } from './roster-teams.js';
import type { PlayerRegistrar } from './player-registrar.js';

/** Invitations and join requests between teams and players. */
export class TeamInvites {
  constructor(
    private readonly store: RosterStore,
    private readonly audit: AuditRecorder,
    private readonly inviteNotifier: ((notice: TeamInviteNotice) => Promise<void>) | null = null,
    private readonly teams: RosterTeams,
    private readonly registrar: PlayerRegistrar,
    private readonly sources: RosterSources,
  ) {}

  async createInvite(input: CreateInviteDto) {
    const existing = await this.store.invites.between(input.team_id, input.user_id);
    if (existing?.status === 'pending') return existing;
    const invite = existing
      ? await this.store.invites.update(existing.id, { ...input, status: 'pending', respondedAt: null, updatedAt: new Date() })
      : await this.store.invites.insert(input);
    if (!invite) throw new RosterError('Invite could not be created');
    await this.audit({ action: 'invite.create', entityType: 'team_invite', entityId: String(invite.id), after: invite });
    return invite;
  }

  /**
   * Opens an invite, or a join request when the player is the one asking. When the other
   * side was already waiting for exactly this, both agree and the player joins at once.
   */
  async openInvite(input: { team_id: number; user_id: number; invited_by: number }) {
    const existing = await this.store.invites.between(input.team_id, input.user_id);
    if (existing?.status === 'pending' && isJoinRequest(existing) !== isJoinRequest(input)) {
      return this.completeInvite(existing, true);
    }
    const invite = await this.createInvite(input);
    if (!isJoinRequest(input) && existing?.status !== 'pending') await this.notifyInvite(invite);
    return invite;
  }

  private async notifyInvite(invite: TeamInvite) {
    if (!this.inviteNotifier) return;
    const team = await this.store.teams.team(invite.team_id);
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

  /** A registered free agent asks a team to take them; the captain answers. */
  async requestToJoin(edition_id: number, user_id: number, team_id: number) {
    const edition = await this.teams.assertPlayersFormTeams(edition_id);
    const team = await this.teams.requireTeam(team_id);
    if (team.edition_id !== edition_id) {
      throw new RosterError('Player and team belong to different editions', 'EDITION_MISMATCH');
    }
    if (!await this.teams.playerOf(edition_id, user_id)) {
      throw new RosterError('Register as a player before asking to join a team', 'NOT_FOUND');
    }
    await this.teams.assertWithoutTeam(edition_id, user_id);
    const cap = rosterCap(edition);
    if (await this.teams.rosterSize(team_id) >= cap) {
      throw new RosterError(`Team is full (${cap} players)`, 'TEAM_FULL');
    }
    return this.openInvite({ team_id, user_id, invited_by: user_id });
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
    if (!edition || !open) {
      return { canInvite: false, canRequest: false, received: [], requests: [], sent: [], requested: [] };
    }

    const invites = await this.store.invites.pendingFor(edition_id, user_id);
    const people = await usersById(this.sources, invites.map((invite) => invite.user_id));
    const rows = invites.flatMap((invite) => {
      const user = people.get(invite.user_id);
      return user ? [{ ...invite, username: user.username, avatarUrl: user.avatarUrl }] : [];
    });
    const team = mine?.team_id != null ? await this.teams.getTeam(mine.team_id) : null;
    const leads = team?.captain_id === user_id;
    const ofTeam = rows.filter((row) => leads && row.team_id === team?.id);
    const freeAgent = Boolean(mine) && mine?.team_id == null;
    return {
      canInvite: leads && await this.teams.rosterSize(team!.id) < rosterCap(edition),
      canRequest: freeAgent,
      requested: freeAgent ? rows.filter((row) => row.user_id === user_id && isJoinRequest(row)) : [],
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
    return this.store.invites.ofTeam(team_id);
  }

  private async getPendingInvite(id: number) {
    const invite = await this.store.invites.invite(id);
    if (!invite) throw new RosterError('Invite not found', 'NOT_FOUND');
    if (invite.status !== 'pending') throw new RosterError('Invite is no longer pending', 'INVALID_STATE');
    return invite;
  }

  private async setInviteStatus(invite: TeamInvite, status: string) {
    const updated = await this.store.invites.update(invite.id, { status, respondedAt: new Date(), updatedAt: new Date() });
    await this.audit({ action: `invite.${status}`, entityType: 'team_invite', entityId: String(invite.id), before: invite, after: updated });
    return updated;
  }
}
