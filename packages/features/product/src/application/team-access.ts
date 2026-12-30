import type { ProductSources } from '../sources.js';
import type { ProductStore } from '../stores.js';
import { DomainError } from '@osutourney/domain-kit';
import { asArray, asObject } from '../domain/sheets/team-sheet-fields.js';

/** `captain` ⊂ `editor` ⊂ `member`: each level can do everything the next one can. */
export type TeamAccessLevel = 'none' | 'member' | 'editor' | 'captain';

export type TeamAccessTarget =
  | { kind: 'team'; id: number }
  | { kind: 'sheet'; id: number }
  | { kind: 'workspace'; id: number };

export type TeamAccessContext = {
  teamId: number;
  editionId: number | null;
  captainId: number | null;
  /** Registered player row of the actor on this team, if any. */
  actorIsPlayer: boolean;
  /** The captain made that player an editor of the team sheet. */
  actorIsEditor: boolean;
  workspaceSettings: Record<string, unknown>;
};

const LEVEL_RANK: Record<TeamAccessLevel, number> = { none: 0, member: 1, editor: 2, captain: 3 };

export function satisfiesLevel(actual: TeamAccessLevel, required: Exclude<TeamAccessLevel, 'none'>): boolean {
  return LEVEL_RANK[actual] >= LEVEL_RANK[required];
}

/** Pure policy: what may `userId` do on this team? */
export function teamAccessLevel(context: TeamAccessContext, userId: number): TeamAccessLevel {
  const settings = context.workspaceSettings;
  const isOwner = context.captainId === userId
    || Number(settings.owner_user_id) === userId
    || Number(settings.captain_user_id) === userId;
  if (isOwner) return 'captain';
  if (context.actorIsEditor) return 'editor';
  const listed = asArray(settings.members ?? settings.member_user_ids).some((value) => Number(value) === userId);
  return context.actorIsPlayer || listed ? 'member' : 'none';
}

/** Resolves who owns a team resource and what an actor may do with it. */
export class TeamAccessService {
  constructor(private readonly store: ProductStore, private readonly sources: ProductSources) {}

  async context(target: TeamAccessTarget, userId: number): Promise<TeamAccessContext> {
    const teamId = await this.teamIdOf(target);
    const team = await this.sources.team(this.store.replica, teamId);
    if (!team) throw DomainError.notFound('Team not found');
    const workspace = await this.store.workspaces.settingsOfTeam(teamId);
    const roster = await this.sources.teamPlayers(this.store.replica, teamId);
    const player = roster.find((row) => row.user_id === userId);
    const editors = asArray(team.editorPlayerIds).map(Number);
    return {
      teamId,
      editionId: team.edition_id ?? null,
      captainId: team.captain_id ?? null,
      actorIsPlayer: Boolean(player),
      actorIsEditor: player !== undefined && editors.includes(player.id),
      workspaceSettings: asObject(workspace?.settings),
    };
  }

  async levelOf(target: TeamAccessTarget, userId: number) {
    const context = await this.context(target, userId);
    return { context, level: teamAccessLevel(context, userId) };
  }

  private async teamIdOf(target: TeamAccessTarget): Promise<number> {
    if (target.kind === 'team') return target.id;
    if (target.kind === 'sheet') {
      const sheet = await this.store.sheets.teamOf(target.id);
      if (!sheet) throw DomainError.notFound('Team sheet not found');
      return sheet.team_id;
    }
    const workspace = await this.store.workspaces.teamOf(target.id);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace.team_id;
  }
}
