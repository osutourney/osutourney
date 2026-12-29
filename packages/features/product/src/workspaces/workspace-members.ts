import { answerTeamInvite, updatePlayer, updateTeam, upsertTeamInvite } from '@osutourney/roster';
import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import { editions, teams, teamInvites, teamWorkspaces, players, tournaments, users, type DbPair } from '@osutourney/database';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { rosterBlock } from '@osutourney/contracts/roster-rules';
import { noticeLanguage } from '@osutourney/contracts/tournament-language';
import { getTableColumns, and, eq, sql } from 'drizzle-orm';
import { asArray, asObject } from '../team-sheet-fields.js';
import { type WorkspaceInviteNotifier } from '../product-support.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { ProductLookups } from '../product-lookups.js';

/** Who belongs to a workspace: invites, join links and captaincy. */
export class WorkspaceMembers {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly inviteNotifier: WorkspaceInviteNotifier | undefined,
    private readonly frontendUrl = '',
    private readonly store: WorkspaceStore,
    private readonly lookups: ProductLookups,
  ) {}

  async createWorkspaceJoinLink(id: number) {
    const token = randomBytes(24).toString('base64url');
    const workspace = await this.store.patchWorkspace(id, (settings) => ({
      ...settings,
      joinLink: { token, createdAt: new Date().toISOString() },
    }), 'team_workspace.create_join_link');
    return { workspace, token };
  }

  async getWorkspaceJoinLink(id: number) {
    const workspace = await this.store.visibleWorkspace(await this.lookups.workspace(id));
    const joinLink = asObject(asObject(workspace.settings).joinLink);
    if (typeof joinLink.token !== 'string') return null;
    return { workspace, token: joinLink.token };
  }

  revokeWorkspaceJoinLink(id: number) {
    return this.store.patchWorkspace(id, (settings) => {
      const { joinLink: _removed, ...rest } = settings;
      return rest;
    }, 'team_workspace.revoke_join_link');
  }

  async acceptWorkspaceOpenToken(token: string, user_id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces)
      .where(sql`${teamWorkspaces.settings}->'joinLink'->>'token' = ${token}`)
      .limit(1);
    if (!workspace) throw DomainError.notFound('Open token not found');
    const joinLink = asObject(asObject(workspace.settings).joinLink);
    if (joinLink.token !== token) throw DomainError.notFound('Open token not found');
    const expiresAt = typeof joinLink.expiresAt === 'string' ? new Date(joinLink.expiresAt) : null;
    if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
      throw DomainError.invalid('Open token expired');
    }

    const team = await this.lookups.team(workspace.team_id);
    if (team.edition_id != null) await this.joinEditionTeamAs(user_id, team.edition_id, workspace.team_id);

    const ids = (list: unknown) => asArray(list).map(Number).filter((n) => Number.isFinite(n));
    // Built from the settings read under the lock: two people may open the link at once.
    const updated = await this.store.patchWorkspace(workspace.id, (settings) => ({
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

  private async joinEditionTeamAs(user_id: number, edition_id: number, team_id: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    if (!player) throw DomainError.notFound('Registered player not found');
    if (player.team_id !== team_id) await this.joinEditionTeam(player, team_id);
  }

  /**
   * A link or an invite is not a way around the roster rules: players only join teams on their own
   * while they form them, with a free spot, and never leave another team by opening it.
   */
  private async joinEditionTeam(player: typeof players.$inferSelect, team_id: number) {
    if (player.team_id != null) throw DomainError.conflict('You already belong to a team', 'DUPLICATE');
    await this.db.dbWrite.transaction(async (tx) => {
      // The lock keeps two players off the last spot.
      const [edition] = await tx.select({
        status: editions.status, formation: editions.teamFormationMode,
        teamSize: editions.teamSize, teamRoster: editions.teamRoster, settings: editions.settings,
      }).from(teams).innerJoin(editions, eq(teams.edition_id, editions.id))
        .where(eq(teams.id, team_id)).limit(1).for('update', { of: teams });
      if (edition?.status !== 'registration' || normalizeTeamFormationMode(edition.formation) !== 'players') {
        throw DomainError.invalid('Teams are closed in this edition', 'TEAMS_CLOSED');
      }
      const members = await tx.select({ tier: players.tier }).from(players).where(eq(players.team_id, team_id));
      const block = rosterBlock(edition, members.map((member) => member.tier), player.tier);
      if (block) throw DomainError.conflict(block.message, block.code);
      const [current] = await tx.select({ team_id: players.team_id }).from(players)
        .where(eq(players.id, player.id)).limit(1).for('update');
      if (current?.team_id != null) throw DomainError.conflict('You already belong to a team', 'DUPLICATE');
      await updatePlayer(tx, player.id, { team_id });
    });
  }

  listInvites(workspaceId: number) {
    return this.lookups.workspace(workspaceId).then((workspace) =>
      this.db.dbRead.select({ ...getTableColumns(teamInvites), username: users.username }).from(teamInvites)
        .innerJoin(users, eq(users.id, teamInvites.user_id))
        .where(eq(teamInvites.team_id, workspace.team_id)));
  }

  async declineInvite(workspaceId: number, user_id: number) {
    const workspace = await this.lookups.workspace(workspaceId);
    const [invite] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, workspace.team_id), eq(teamInvites.user_id, user_id))).limit(1);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    const [updated] = await answerTeamInvite(this.db.dbWrite, invite.id, 'declined').returning();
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
    const [member] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.team_id, team_id), eq(players.user_id, user_id))).limit(1);
    if (!member) throw DomainError.invalid('New captain must be a team member');
    const [updated] = await updateTeam(this.db.dbWrite, team_id, { captain_id: user_id }).returning();
    await this.audit({ action: 'team.transfer_captain', entityType: 'team', entityId: String(team_id), after: updated });
    return updated;
  }

  async resolveUserId(input: { user_id?: number; discord_id?: string }): Promise<number> {
    if (typeof input.user_id === 'number' && input.user_id > 0) return input.user_id;
    const discordId = typeof input.discord_id === 'string' ? input.discord_id.trim() : '';
    if (!discordId) throw DomainError.invalid('user_id or discord_id is required');
    const [user] = await this.db.dbRead.select({ id: users.id }).from(users)
      .where(eq(users.discordId, discordId)).limit(1);
    if (!user) throw DomainError.invalid('User not found for discord_id');
    return user.id;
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
    const [invite] = await upsertTeamInvite(this.db.dbWrite, workspace.team_id, user_id, values).returning();
    if (!invite) throw new Error('Invite could not be created');

    const [edition] = team.edition_id == null ? [] : await this.db.dbRead
      .select({ name: editions.name, settings: tournaments.settings })
      .from(editions).innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
      .where(eq(editions.id, team.edition_id)).limit(1);
    const [user] = await this.db.dbRead.select({
      id: users.id,
      discordId: users.discordId,
      username: users.username,
    }).from(users).where(eq(users.id, user_id)).limit(1);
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
    const [invite] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, workspace.team_id), eq(teamInvites.user_id, user_id))).limit(1);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    // A request to join is the player's own: only the captain can accept it.
    if (invite.invited_by === user_id) throw DomainError.forbidden('The captain has to accept this request');
    if (invite.expiresAt && invite.expiresAt <= new Date()) throw DomainError.invalid('Invite has expired', 'EXPIRED');
    const team = await this.lookups.team(workspace.team_id);
    if (team.edition_id != null) await this.joinEditionTeamAs(user_id, team.edition_id, workspace.team_id);
    await answerTeamInvite(this.db.dbWrite, invite.id, 'accepted');
    await this.store.patchWorkspace(workspaceId, (settings) => ({
      ...settings,
      members: [...new Set([
        ...asArray(settings.members).map(Number).filter((n) => Number.isFinite(n)),
        user_id,
      ])],
      member_user_ids: [...new Set([
        ...asArray(settings.member_user_ids).map(Number).filter((n) => Number.isFinite(n)),
        user_id,
      ])],
    }), 'team_workspace.accept_invite_members');
    const updated = await this.store.visibleWorkspace(await this.lookups.workspace(workspaceId));
    await this.audit({ action: 'team_workspace.accept_invite', entityType: 'team_workspace', entityId: String(workspaceId), after: { user_id } });
    return updated;
  }

  /** Guests can be taken off; the players of the edition team come and go with the roster. */
  async removeMember(id: number, user_id: number) {
    const { team_id } = await this.lookups.workspace(id);
    const [player] = await this.db.dbRead.select({ id: players.id }).from(players)
      .where(and(eq(players.team_id, team_id), eq(players.user_id, user_id))).limit(1);
    if (player) {
      throw DomainError.conflict('This person plays in the edition team: change the team roster instead', 'TEAM_MEMBER');
    }
    const without = (value: unknown) => asArray(value).filter((entry) => Number(entry) !== user_id);
    return this.store.patchWorkspace(id, (settings) => ({
      ...settings,
      members: without(settings.members),
      ...(settings.member_user_ids === undefined ? {} : { member_user_ids: without(settings.member_user_ids) }),
    }), 'team_workspace.remove_member');
  }
}
