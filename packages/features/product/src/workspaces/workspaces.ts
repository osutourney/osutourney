import { insertTeam, updateTeam } from '@osutourney/roster';
import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { CreateStandaloneWorkspaceDto, UpsertWorkspaceSheetDto } from '@osutourney/contracts/features';
import { teamWorkspaces, type DbPair } from '@osutourney/database';
import { asc, eq } from 'drizzle-orm';
import { asArray, asObject, type JsonObject } from '../team-sheet-fields.js';
import { visibleSheetContent } from '../sheet-visibility.js';
import { slugifyWorkspaceName, shortNameFromWorkspace, withoutPeople, mergeSettings } from '../product-support.js';
import type { SheetStore } from '../sheets/sheet-store.js';
import type { WorkspaceMembers } from './workspace-members.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { ProductLookups } from '../product-lookups.js';

/** Creating, opening and configuring workspaces. */
export class Workspaces {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly sheets: SheetStore,
    private readonly members: WorkspaceMembers,
    private readonly store: WorkspaceStore,
    private readonly lookups: ProductLookups,
  ) {}

  async ensureWorkspace(team_id: number, slug: string) {
    const [existing] = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    if (existing) return existing;
    const [created] = await this.db.dbWrite.insert(teamWorkspaces).values({ team_id, slug }).returning();
    if (!created) throw new Error('Workspace could not be created');
    await this.audit({ action: 'team_workspace.ensure', entityType: 'team_workspace', entityId: String(created.id), after: created });
    return created;
  }

  async createStandaloneWorkspace(ownerUserId: number, input: CreateStandaloneWorkspaceDto) {
    const name = input.name.trim();
    const slugBase = slugifyWorkspaceName(name);
    const slug = `${slugBase}-${randomBytes(3).toString('hex')}`;
    const settings: JsonObject = {
      owner_user_id: ownerUserId,
      captain_user_id: ownerUserId,
      member_user_ids: [ownerUserId],
      members: [ownerUserId],
      team_size: input.team_size,
      team_roster: input.team_roster,
      win_condition: input.win_condition,
      default_map_slots: input.default_map_slots ?? ['NM', 'HD', 'HR', 'DT', 'FM'],
      qualifier_map_slots: input.qualifier_map_slots ?? ['NM', 'HD', 'HR', 'DT', 'FM'],
      appearance: input.appearance ?? {},
      rounds: [],
      roundBeatmaps: {},
      prep: {},
    };
    const [team] = await insertTeam(this.db.dbWrite, {
      edition_id: null,
      captain_id: ownerUserId,
      name,
      shortName: shortNameFromWorkspace(name),
      status: 'forming',
      source: 'workspace',
      editorPlayerIds: [],
      countries: [],
      settings: {
        team_size: input.team_size,
        team_roster: input.team_roster,
        win_condition: input.win_condition,
      },
    }).returning();
    if (!team) throw new Error('Standalone team could not be created');
    const [workspace] = await this.db.dbWrite.insert(teamWorkspaces).values({
      team_id: team.id,
      slug: slug.slice(0, 64),
      settings,
    }).returning();
    if (!workspace) throw new Error('Standalone workspace could not be created');
    const sheet = await this.sheets.ensureTeamSheet(team.id, 'default');
    await this.audit({
      action: 'team_workspace.create_standalone',
      entityType: 'team_workspace',
      entityId: String(workspace.id),
      after: { workspace, team, sheet },
    });
    if (input.invite_user_id && input.invite_user_id !== ownerUserId) {
      await this.members.createInvite(workspace.id, {
        user_id: input.invite_user_id,
        invited_by: ownerUserId,
      });
    }
    return this.store.enrichWorkspace(workspace);
  }

  async listMyWorkspaces(userId: number) {
    const workspaces = await this.db.dbRead.select().from(teamWorkspaces).orderBy(asc(teamWorkspaces.updatedAt));
    const teams = await this.lookups.sources.teams(this.db.dbRead, workspaces.map((row) => row.team_id));
    const rows = workspaces.flatMap((workspace) => {
      const team = teams.find((candidate) => candidate.id === workspace.team_id);
      return team ? [{ workspace, team }] : [];
    });

    const mine = rows.filter(({ workspace, team }) => {
      if (team.captain_id === userId) return true;
      const settings = asObject(workspace.settings);
      const members = asArray(settings.members ?? settings.member_user_ids);
      return members.some((value) => Number(value) === userId)
        || Number(settings.owner_user_id) === userId
        || Number(settings.captain_user_id) === userId;
    });

    const enriched = [];
    for (const row of mine) {
      enriched.push(await this.store.enrichWorkspace(row.workspace, row.team));
    }
    return enriched;
  }

  /**
   * Ensure a linked workspace for the caller's team in an edition, sync mappool
   * sheets, and return the workspace + default practice sheet id.
   */
  async ensureEditionTeamWorkspace(editionId: number, userId: number) {
    const player = await this.lookups.sources.editionPlayer(this.db.dbRead, editionId, userId);
    if (!player?.team_id) throw DomainError.invalid('You are not on a team in this edition');
    const team = await this.lookups.team(player.team_id);
    if (team.edition_id !== editionId) throw DomainError.invalid('Team is not part of this edition');

    const workspace = await this.ensureWorkspace(team.id, `edition-${editionId}-team-${team.id}`);
    await this.store.patchWorkspace(workspace.id, (settings) => ({
      ...settings,
      edition_id: editionId,
      team_id: team.id,
      owner_user_id: settings.owner_user_id ?? team.captain_id ?? userId,
      captain_user_id: settings.captain_user_id ?? team.captain_id ?? userId,
      members: [...new Set([
        ...asArray(settings.members).map(Number).filter((n) => Number.isFinite(n)),
        userId,
      ])],
    }), 'team_workspace.ensure_edition_team');

    await this.sheets.syncTeamSheetsForTeam(team.id);
    const sheet = await this.sheets.ensureTeamSheet(team.id, 'default');
    const fresh = await this.lookups.workspace(workspace.id);
    return {
      workspace: await this.store.enrichWorkspace(fresh, team),
      sheet: { ...sheet, content: visibleSheetContent(sheet.content, await this.lookups.hiddenFrom(editionId)) },
      team,
      player,
    };
  }

  async getWorkspace(id: number) {
    await this.store.normalizeWorkspaceIfNeeded(id);
    const workspace = await this.lookups.workspace(id);
    return this.store.viewWorkspace(workspace);
  }

  async getWorkspaceByTeam(team_id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    if (!workspace) return null;
    await this.store.normalizeWorkspaceIfNeeded(workspace.id);
    return this.store.viewWorkspace(await this.lookups.workspace(workspace.id));
  }

  patchWorkspacePrep(id: number, prep: JsonObject) {
    return this.store.patchWorkspace(id, (settings) => ({
      ...settings,
      prep: { ...asObject(settings.prep), ...prep },
    }), 'team_workspace.patch_prep');
  }

  async getWorkspaceSheet(id: number) {
    const workspace = await this.lookups.workspace(id);
    const sheet = asObject(asObject(workspace.settings).sheet);
    return {
      workspace_id: id,
      title: typeof sheet.title === 'string' ? sheet.title : 'Practice',
      beatmap_ids: Array.isArray(sheet.beatmap_ids)
        ? sheet.beatmap_ids.filter((value): value is number => typeof value === 'number')
        : [],
    };
  }

  upsertWorkspaceSheet(id: number, input: UpsertWorkspaceSheetDto) {
    return this.store.patchWorkspace(id, (settings) => {
      const sheet = asObject(settings.sheet);
      return {
        ...settings,
        sheet: {
          ...sheet,
          title: input.title ?? (typeof sheet.title === 'string' ? sheet.title : 'Practice'),
          beatmap_ids: input.beatmap_ids ?? (
            Array.isArray(sheet.beatmap_ids) ? sheet.beatmap_ids : []
          ),
        },
      };
    }, 'team_workspace.upsert_sheet');
  }

  async updateTeamIcon(team_id: number, iconUrl: string | null) {
    const [updated] = await updateTeam(this.db.dbWrite, team_id, { logoUrl: iconUrl }).returning();
    if (!updated) throw DomainError.notFound('Team not found');
    await this.audit({ action: 'team.update_icon', entityType: 'team', entityId: String(team_id), after: updated });
    return updated;
  }

  /**
   * General workspace edit. Settings are deep-merged so partial edits cannot
   * erase rounds, prep or join links; people only change through their own actions.
   */
  async patchWorkspaceGeneral(id: number, input: {
    slug?: string;
    name?: string;
    iconUrl?: string | null;
    settings?: JsonObject;
  }) {
    const workspace = await this.lookups.workspace(id);
    if (input.name !== undefined) {
      const team = await this.lookups.team(workspace.team_id);
      const [updatedTeam] = await updateTeam(this.db.dbWrite, team.id, { name: input.name }).returning();
      await this.audit({
        action: 'team.update_name', entityType: 'team', entityId: String(team.id),
        before: { name: team.name }, after: { name: updatedTeam?.name },
      });
    }
    const updated = await this.store.patchWorkspace(
      id,
      (settings) => mergeSettings(settings, {
        ...withoutPeople(input.settings ?? {}),
        ...(input.iconUrl !== undefined ? { iconUrl: input.iconUrl } : {}),
      }),
      'team_workspace.patch',
      { slug: input.slug },
    );
    return updated;
  }

  updateWorkspaceIcon(id: number, iconUrl: string | null) {
    return this.store.patchWorkspace(id, (settings) => ({ ...settings, iconUrl }), 'team_workspace.update_icon');
  }
}
