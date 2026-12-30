import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { CreateStandaloneWorkspaceDto, UpsertWorkspaceSheetDto } from '@osutourney/contracts/features';
import type { ProductStore } from '../../stores.js';
import { asArray, asObject, type JsonObject } from '../../domain/sheets/team-sheet-fields.js';
import { visibleSheetContent } from '../../domain/sheets/sheet-visibility.js';
import { slugifyWorkspaceName, shortNameFromWorkspace, withoutPeople, mergeSettings } from './workspace-settings.js';
import type { SheetWriter } from '../sheets/sheet-writer.js';
import type { WorkspaceMembers } from './workspace-members.js';
import type { WorkspaceViews } from './workspace-views.js';
import type { ProductLookups } from '../product-lookups.js';

/** Creating, opening and configuring workspaces. */
export class Workspaces {
  constructor(
    private readonly store: ProductStore,
    private readonly audit: AuditRecorder,
    private readonly sheets: SheetWriter,
    private readonly members: WorkspaceMembers,
    private readonly views: WorkspaceViews,
    private readonly lookups: ProductLookups,
  ) {}

  async ensureWorkspace(team_id: number, slug: string) {
    const existing = await this.store.workspaces.ofTeam(team_id);
    if (existing) return existing;
    const created = await this.store.workspaces.insert({ team_id, slug });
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
    // All or nothing: a team left without its workspace could not be seen or removed.
    const { team, workspace, sheet } = await this.store.transaction(async (tx, store) => {
      const team = await this.lookups.sources.insertTeam(tx, {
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
      });
      if (!team) throw new Error('Standalone team could not be created');
      const workspace = await store.workspaces.insert({ team_id: team.id, slug: slug.slice(0, 64), settings });
      if (!workspace) throw new Error('Standalone workspace could not be created');
      const sheet = await store.sheets.insert({ team_id: team.id, name: 'default' });
      if (!sheet) throw new Error('Team sheet could not be created');
      return { team, workspace, sheet };
    });
    await this.audit({ action: 'team_sheet.ensure', entityType: 'team_sheet', entityId: String(sheet.id), after: sheet });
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
    return this.views.enrichWorkspace(workspace);
  }

  async listMyWorkspaces(userId: number) {
    const workspaces = await this.store.workspaces.all();
    const teams = await this.lookups.sources.teams(this.store.replica, workspaces.map((row) => row.team_id));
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
      enriched.push(await this.views.enrichWorkspace(row.workspace, row.team));
    }
    return enriched;
  }

  /**
   * Ensure a linked workspace for the caller's team in an edition, sync mappool
   * sheets, and return the workspace + default practice sheet id.
   */
  async ensureEditionTeamWorkspace(editionId: number, userId: number) {
    const player = await this.lookups.sources.editionPlayer(this.store.replica, editionId, userId);
    if (!player?.team_id) throw DomainError.invalid('You are not on a team in this edition');
    const team = await this.lookups.team(player.team_id);
    if (team.edition_id !== editionId) throw DomainError.invalid('Team is not part of this edition');

    const workspace = await this.ensureWorkspace(team.id, `edition-${editionId}-team-${team.id}`);
    await this.views.patchWorkspace(workspace.id, (settings) => ({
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
      workspace: await this.views.enrichWorkspace(fresh, team),
      sheet: { ...sheet, content: visibleSheetContent(sheet.content, await this.lookups.hiddenFrom(editionId)) },
      team,
      player,
    };
  }

  async getWorkspace(id: number) {
    await this.views.normalizeWorkspaceIfNeeded(id);
    const workspace = await this.lookups.workspace(id);
    return this.views.viewWorkspace(workspace);
  }

  async getWorkspaceByTeam(team_id: number) {
    const workspace = await this.store.workspaces.ofTeam(team_id);
    if (!workspace) return null;
    await this.views.normalizeWorkspaceIfNeeded(workspace.id);
    return this.views.viewWorkspace(await this.lookups.workspace(workspace.id));
  }

  patchWorkspacePrep(id: number, prep: JsonObject) {
    return this.views.patchWorkspace(id, (settings) => ({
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
    return this.views.patchWorkspace(id, (settings) => {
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
    const updated = await this.lookups.sources.updateTeam(this.store.primary, team_id, { logoUrl: iconUrl });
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
      const updatedTeam = await this.lookups.sources.updateTeam(this.store.primary, team.id, { name: input.name });
      await this.audit({
        action: 'team.update_name', entityType: 'team', entityId: String(team.id),
        before: { name: team.name }, after: { name: updatedTeam?.name },
      });
    }
    const updated = await this.views.patchWorkspace(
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
    return this.views.patchWorkspace(id, (settings) => ({ ...settings, iconUrl }), 'team_workspace.update_icon');
  }
}
