import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterBlock } from '@osutourney/rules/roster-rules';
import { noticeLanguage } from '@osutourney/rules/tournament-language';
import type { ProductStore } from '../../stores.js';
import type { Handle } from '../../sources.js';
import { asArray, asObject } from '../../domain/sheets/team-sheet-fields.js';
import type { WorkspaceInviteNotifier } from './workspace-settings.js';
import type { WorkspaceViews } from './workspace-views.js';
import type { ProductLookups } from '../product-lookups.js';

/** Who belongs to a workspace: invites, join links and captaincy. */
export class WorkspaceMembers {
  constructor(
    private readonly store: ProductStore,
    private readonly audit: AuditRecorder,
    private readonly inviteNotifier: WorkspaceInviteNotifier | undefined,
    private readonly frontendUrl = '',
    private readonly views: WorkspaceViews,
    private readonly lookups: ProductLookups,
  ) {}

  async createWorkspaceJoinLink(id: number) {
    const token = randomBytes(24).toString('base64url');
    const workspace = await this.views.patchWorkspace(id, (settings) => ({
      ...settings,
      joinLink: { token, createdAt: new Date().toISOString() },
    }), 'team_workspace.create_join_link');
    return { workspace, token };
  }

  async getWorkspaceJoinLink(id: number) {
    const workspace = await this.views.visibleWorkspace(await this.lookups.workspace(id));
    const joinLink = asObject(asObject(workspace.settings).joinLink);
    if (typeof joinLink.token !== 'string') return null;
    return { workspace, token: joinLink.token };
  }

  revokeWorkspaceJoinLink(id: number) {
    return this.views.patchWorkspace(id, (settings) => {
      const { joinLink: _removed, ...rest } = settings;
      return rest;
    }, 'team_workspace.revoke_join_link');
  }

  async acceptWorkspaceOpenToken(token: string, user_id: number) {
    const workspace = await this.store.workspaces.byJoinToken(token);
    if (!workspace) throw DomainError.notFound('Open token not found');
    const joinLink = asObject(asObject(workspace.settings).joinLink);
    if (joinLink.token !== token) throw DomainError.notFound('Open token not found');
    const expiresAt = typeof joinLink.expiresAt === 'string' ? new Date(joinLink.expiresAt) : null;
    if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
      throw DomainError.invalid('Open token expired');
    }

    const team = await this.lookups.team(workspace.team_id);
    const player = team.edition_id == null ? undefined : await this.playerToSeat(user_id, team.edition_id, workspace.team_id);
    if (player) await this.store.transaction((tx) => this.joinEditionTeam(tx, player, workspace.team_id));

    const ids = (list: unknown) => asArray(list).map(Number).filter((n) => Number.isFinite(n));
    // Built from the settings read under the lock: two people may open the link at once.
    const updated = await this.views.patchWorkspace(workspace.id, (settings) => ({
      ...settings,
      members: [...new Set([...ids(settings.members ?? settings.member_user_ids), user_id])],
      member_user_ids: [...new Set([...ids(settings.member_user_ids), user_id])],
    }), 'team_workspace.accept_open_token');
    await this.audit({
      action: 'team_workspace.accept_open_token',
      entityType: 'team_workspace',
      entityId: String(workspace.id),
      after: { user_id, token: true },
    });
    return updated;
  }

  /** The registered player this takes into the team; `undefined` when already on it. */
  private async playerToSeat(user_id: number, edition_id: number, team_id: number) {
    const player = await this.lookups.sources.editionPlayer(this.store.replica, edition_id, user_id);
    if (!player) throw DomainError.notFound('Registered player not found');
    return player.team_id === team_id ? undefined : player;
  }

  /**
   * A link or an invite is not a way around the roster rules: players only join teams on their own
   * while they form them, with a free spot, and never leave another team by opening it.
   */
  private async joinEditionTeam(
    tx: Handle, player: { id: number; team_id: number | null; tier: string | null }, team_id: number,
  ) {
    if (player.team_id != null) throw DomainError.conflict('You already belong to a team', 'DUPLICATE');
    // The lock keeps two players off the last spot.
    const team = await this.lookups.sources.lockTeam(tx, team_id);
    const found = team?.edition_id == null ? undefined : await this.lookups.sources.edition(tx, team.edition_id);
    const edition = found && { ...found, formation: found.teamFormationMode };
    if (edition?.status !== 'registration' || normalizeTeamFormationMode(edition.formation) !== 'players') {
      throw DomainError.invalid('Teams are closed in this edition', 'TEAMS_CLOSED');
    }
    const members = await this.lookups.sources.teamPlayers(tx, team_id);
    const block = rosterBlock(edition, members.map((member) => member.tier), player.tier);
    if (block) throw DomainError.conflict(block.message, block.code);
    const current = await this.lookups.sources.lockPlayer(tx, player.id);
    if (current?.team_id != null) throw DomainError.conflict('You already belong to a team', 'DUPLICATE');
    await this.lookups.sources.updatePlayer(tx, player.id, { team_id });
  }

  listInvites(workspaceId: number) {
    return this.lookups.workspace(workspaceId).then(async (workspace) => {
      const invites = await this.lookups.sources.invites(this.store.replica, workspace.team_id);
      const people = await this.lookups.sources.users(this.store.replica, invites.map((invite) => invite.user_id));
      return invites.flatMap((invite) => {
        const user = people.find((candidate) => candidate.id === invite.user_id);
        return user ? [{ ...invite, username: user.username }] : [];
      });
    });
  }

  async declineInvite(workspaceId: number, user_id: number) {
    const workspace = await this.lookups.workspace(workspaceId);
    const invite = await this.lookups.sources.invite(this.store.replica, workspace.team_id, user_id);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    const updated = await this.lookups.sources.answerTeamInvite(this.store.primary, invite.id, 'declined');
    await this.audit({
      action: 'team_workspace.decline_invite',
      entityType: 'team_workspace',
      entityId: String(workspaceId),
      before: invite,
      after: updated,
    });
    return updated;
  }

  async transferCaptain(team_id: number, user_id: number) {
    const member = (await this.lookups.sources.teamPlayers(this.store.replica, team_id)).find((player) => player.user_id === user_id);
    if (!member) throw DomainError.invalid('New captain must be a team member');
    const updated = await this.lookups.sources.updateTeam(this.store.primary, team_id, { captain_id: user_id });
    await this.audit({ action: 'team.transfer_captain', entityType: 'team', entityId: String(team_id), after: updated });
    return updated;
  }

  /** Editors are players of the team who may also generate its lineups. */
  async setSheetEditor(team_id: number, user_id: number, editor: boolean) {
    const player = (await this.lookups.sources.teamPlayers(this.store.replica, team_id))
      .find((row) => row.user_id === user_id);
    if (!player) throw DomainError.invalid('Only players of the team can be editors');
    const team = await this.lookups.team(team_id);
    const others = asArray(team.editorPlayerIds).map(Number).filter((id) => id !== player.id);
    const updated = await this.lookups.sources.updateTeam(this.store.primary, team_id, {
      editorPlayerIds: editor ? [...others, player.id] : others,
    });
    await this.audit({
      action: editor ? 'team.add_sheet_editor' : 'team.remove_sheet_editor',
      entityType: 'team', entityId: String(team_id), after: updated,
    });
    return updated;
  }

  async resolveUserId(input: { user_id?: number; discord_id?: string }): Promise<number> {
    if (typeof input.user_id === 'number' && input.user_id > 0) return input.user_id;
    const discordId = typeof input.discord_id === 'string' ? input.discord_id.trim() : '';
    if (!discordId) throw DomainError.invalid('user_id or discord_id is required');
    const userId = await this.lookups.sources.userIdByDiscordId(this.store.replica, discordId);
    if (userId == null) throw DomainError.invalid('User not found for discord_id');
    return userId;
  }

  async createInvite(
    workspaceId: number,
    input: { user_id?: number; discord_id?: string; invited_by: number; expiresAt?: Date | null },
  ) {
    const workspace = await this.lookups.workspace(workspaceId);
    const user_id = await this.resolveUserId(input);
    const team = await this.lookups.team(workspace.team_id);
    const members = asArray(asObject(workspace.settings).members).map(Number);
    if (user_id === input.invited_by || members.includes(user_id)) {
      throw DomainError.conflict('This user is already on the team', 'DUPLICATE');
    }
    // One row per user and team: an answered or expired invite is sent again.
    const values = { invited_by: input.invited_by, expiresAt: input.expiresAt ?? null };
    const invite = await this.lookups.sources.upsertTeamInvite(
      this.store.primary, workspace.team_id, user_id, values,
    );
    if (!invite) throw new Error('Invite could not be created');

    const found = team.edition_id == null ? undefined : await this.lookups.sources.edition(this.store.replica, team.edition_id);
    const tournament = found ? await this.lookups.sources.tournament(this.store.replica, found.tournament_id) : undefined;
    const edition = found && tournament ? { name: found.name, settings: tournament.settings } : undefined;
    const [user] = await this.lookups.sources.users(this.store.replica, [user_id]);
    const discord_id = (typeof input.discord_id === 'string' ? input.discord_id.trim() : '') || user?.discordId || null;
    // Without an edition the site picks the language of whoever opens the link.
    const prefix = edition ? `/${noticeLanguage(edition.settings)}` : '';
    const inviteUrl = `${this.frontendUrl.replace(/\/$/, '')}${prefix}/sheets/workspace-invites/${workspaceId}`;
    let dmQueued = false;
    if (this.inviteNotifier && discord_id) {
      await this.inviteNotifier({
        user_id,
        discord_id,
        edition_id: team.edition_id,
        editionName: edition?.name ?? null,
        teamName: team.name,
        inviteUrl,
      });
      dmQueued = true;
    }

    await this.audit({
      action: 'team_workspace.invite',
      entityType: 'team_workspace',
      entityId: String(workspaceId),
      after: { ...invite, discord_id, dmQueued, inviteUrl },
    });
    return { invite, inviteUrl, dmQueued, discord_id };
  }

  async acceptInvite(workspaceId: number, user_id: number) {
    const workspace = await this.lookups.workspace(workspaceId);
    const invite = await this.lookups.sources.invite(this.store.replica, workspace.team_id, user_id);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    // A request to join is the player's own: only the captain can accept it.
    if (invite.invited_by === user_id) throw DomainError.forbidden('The captain has to accept this request');
    if (invite.expiresAt && invite.expiresAt <= new Date()) throw DomainError.invalid('Invite has expired', 'EXPIRED');
    const team = await this.lookups.team(workspace.team_id);
    const player = team.edition_id == null ? undefined : await this.playerToSeat(user_id, team.edition_id, workspace.team_id);
    // The seat, the answered invite and the membership are saved together or not at all.
    const saved = await this.store.transaction(async (tx, store) => {
      if (player) await this.joinEditionTeam(tx, player, workspace.team_id);
      await this.lookups.sources.answerTeamInvite(tx, invite.id, 'accepted');
      return this.views.writeWorkspace(store, workspaceId, (settings) => ({
        ...settings,
        members: [...new Set([
          ...asArray(settings.members).map(Number).filter((n) => Number.isFinite(n)),
          user_id,
        ])],
        member_user_ids: [...new Set([
          ...asArray(settings.member_user_ids).map(Number).filter((n) => Number.isFinite(n)),
          user_id,
        ])],
      }));
    });
    await this.views.announceWorkspace(saved, 'team_workspace.accept_invite_members');
    const updated = await this.views.visibleWorkspace(await this.lookups.workspace(workspaceId));
    await this.audit({ action: 'team_workspace.accept_invite', entityType: 'team_workspace', entityId: String(workspaceId), after: { user_id } });
    return updated;
  }

  /** Guests can be taken off; the players of the edition team come and go with the roster. */
  async removeMember(id: number, user_id: number) {
    const { team_id } = await this.lookups.workspace(id);
    const player = (await this.lookups.sources.teamPlayers(this.store.replica, team_id)).find((seat) => seat.user_id === user_id);
    if (player) {
      throw DomainError.conflict('This person plays in the edition team: change the team roster instead', 'TEAM_MEMBER');
    }
    const without = (value: unknown) => asArray(value).filter((entry) => Number(entry) !== user_id);
    return this.views.patchWorkspace(id, (settings) => ({
      ...settings,
      members: without(settings.members),
      ...(settings.member_user_ids === undefined ? {} : { member_user_ids: without(settings.member_user_ids) }),
    }), 'team_workspace.remove_member');
  }
}
