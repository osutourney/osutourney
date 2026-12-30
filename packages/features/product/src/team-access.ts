import type { ProductSources } from './infrastructure/sources.js';
import { DomainError } from '@osutourney/domain-kit';
import { teamSheets, teamWorkspaces, type DbPair } from '@osutourney/database';
import { eq } from 'drizzle-orm';
import { asArray, asObject } from './team-sheet-fields.js';

/** `captain` ⊂ `member`: a captain can do everything a member can. */
export type TeamAccessLevel = 'none' | 'member' | 'captain';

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
  workspaceSettings: Record<string, unknown>;
};

const LEVEL_RANK: Record<TeamAccessLevel, number> = { none: 0, member: 1, captain: 2 };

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
  const listed = asArray(settings.members ?? settings.member_user_ids).some((value) => Number(value) === userId);
  return context.actorIsPlayer || listed ? 'member' : 'none';
}

/** Resolves who owns a team resource and what an actor may do with it. */
export class TeamAccessService {
  constructor(private readonly db: DbPair, private readonly sources: ProductSources) {}

  async context(target: TeamAccessTarget, userId: number): Promise<TeamAccessContext> {
    const teamId = await this.teamIdOf(target);
    const team = await this.sources.team(this.db.dbRead, teamId);
    if (!team) throw DomainError.notFound('Team not found');
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, teamId)).limit(1);
    const roster = await this.sources.teamPlayers(this.db.dbRead, teamId);
    return {
      teamId,
      editionId: team.edition_id ?? null,
      captainId: team.captain_id ?? null,
      actorIsPlayer: roster.some((player) => player.user_id === userId),
      workspaceSettings: asObject(workspace?.settings),
    };
  }

  async levelOf(target: TeamAccessTarget, userId: number) {
    const context = await this.context(target, userId);
    return { context, level: teamAccessLevel(context, userId) };
  }

  private async teamIdOf(target: TeamAccessTarget): Promise<number> {
    if (target.kind === 'team') return target.id;
    const db = this.db.dbRead;
    if (target.kind === 'sheet') {
      const [sheet] = await db.select({ team_id: teamSheets.team_id }).from(teamSheets)
        .where(eq(teamSheets.id, target.id)).limit(1);
      if (!sheet) throw DomainError.notFound('Team sheet not found');
      return sheet.team_id;
    }
    const [workspace] = await db.select({ team_id: teamWorkspaces.team_id }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.id, target.id)).limit(1);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace.team_id;
  }
}
