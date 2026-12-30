import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { TeamRow } from '../../stores.js';
import type { ProductStore, WorkspaceRow, Rewrite } from '../../stores.js';
import { asObject, type JsonObject } from '../../domain/sheets/team-sheet-fields.js';
import { needsWorkspaceRoundsNormalization, normalizeWorkspaceRounds } from '../../domain/workspaces/workspace-rounds-normalize.js';
import { visibleWorkspaceSettings } from '../../domain/sheets/sheet-visibility.js';
import type { ProductLookups } from '../product-lookups.js';
import type { SheetWriter } from '../sheets/sheet-writer.js';

/** Reading and writing a workspace with everything it shows. */
export class WorkspaceViews {
  constructor(
    private readonly store: ProductStore,
    private readonly audit: AuditRecorder,
    private readonly lookups: ProductLookups,
    private readonly sheets: SheetWriter,
  ) {}

  async visibleWorkspace(workspace: WorkspaceRow) {
    const hidden = await this.lookups.hiddenFromTeam(workspace.team_id);
    return { ...workspace, settings: visibleWorkspaceSettings(workspace.settings, hidden) };
  }

  async normalizeWorkspaceIfNeeded(id: number) {
    const workspace = await this.lookups.workspace(id);
    if (!needsWorkspaceRoundsNormalization(workspace.settings)) {
      return { workspace, sheet: null as Awaited<ReturnType<SheetWriter['ensureTeamSheet']>> | null, changed: false };
    }
    const normalized = normalizeWorkspaceRounds(workspace.settings);
    // The sheet first: once the settings are saved the workspace no longer looks legacy, and a
    // failure in between would leave its scores and votes out of the sheet for good.
    const sheet = await this.sheets.ensureTeamSheet(workspace.team_id, 'default');
    const { updated: savedSheet } = await this.sheets.updateSheetContent(sheet.id, (content) => ({
      ...content,
      ...normalized.sheetContent,
      meta: { ...asObject(content.meta), ...asObject(normalized.sheetContent.meta) },
    }));
    const updated = await this.patchWorkspace(
      id,
      // Someone else may have opened the workspace, and edited it, in the meantime.
      (settings) => needsWorkspaceRoundsNormalization(settings) ? normalizeWorkspaceRounds(settings).settings : settings,
      'team_workspace.normalize_rounds',
    );
    return { workspace: updated, sheet: savedSheet ?? sheet, changed: true };
  }

  /** Everything the sheet page shows next to the saved settings. */
  async viewWorkspace(workspace: WorkspaceRow) {
    const [enriched, members, round_maps] = await Promise.all([
      this.enrichWorkspace(workspace),
      this.lookups.teamMembers(workspace.team_id),
      this.roundMaps(workspace),
    ]);
    return { ...enriched, members, round_maps };
  }

  /** osu! data of the edition maps in the team's rounds, by map id. */
  private async roundMaps(workspace: { team_id: number; settings: unknown }) {
    const maps = await this.lookups.editionRoundBeatmaps(workspace.team_id, workspace.settings);
    return Object.fromEntries(maps.map((map) => {
      const metadata = asObject(map.metadata);
      return [map.id, {
        osu_beatmap_id: map.osuBeatmapId,
        beatmapSetId: metadata.beatmapSetId ?? null,
        cover: metadata.coverUrl ?? metadata.cover_url ?? null,
        songUrl: metadata.songUrl ?? null,
        bpm: metadata.bpm ?? null,
        duration: metadata.duration ?? metadata.totalLength ?? null,
      }];
    }));
  }

  async enrichWorkspace(
    workspace: WorkspaceRow,
    teamRow?: TeamRow | null,
  ) {
    const team = teamRow ?? await this.lookups.team(workspace.team_id);
    const settings = asObject(workspace.settings);
    let tournament_name: string | null = null;
    let editionName: string | null = null;
    let gamemode: string | null = null;
    const editionId = team.edition_id
      ?? (typeof settings.edition_id === 'number' ? settings.edition_id : null);
    if (editionId != null) {
      const found = await this.lookups.sources.edition(this.store.replica, editionId);
      const tournament = found ? await this.lookups.sources.tournament(this.store.replica, found.tournament_id) : undefined;
      const edition = found && tournament
        ? { name: found.name, gamemode: found.gamemode, tournamentName: tournament.name } : undefined;
      gamemode = edition?.gamemode ?? null;
      editionName = edition?.name ?? null;
      tournament_name = edition?.tournamentName ?? null;
    }
    const hidden = await this.lookups.hiddenFrom(team.edition_id);
    const sheets = await this.sheets.listTeamSheets(team.id, hidden);
    return {
      ...workspace,
      settings: visibleWorkspaceSettings(settings, hidden),
      name: team.name,
      team_id: team.id,
      captain_id: team.captain_id,
      edition_id: editionId,
      tournament_name: tournament_name
        ?? (typeof settings.external_tournament_name === 'string' ? settings.external_tournament_name : null)
        ?? (typeof settings.externalTournamentName === 'string' ? settings.externalTournamentName : null),
      editionName,
      gamemode,
      standalone: editionId == null,
      icon: team.logoUrl ?? (typeof settings.iconUrl === 'string' ? settings.iconUrl : null),
      sheets,
      default_sheet_id: sheets.find((s) => s.name === 'default')?.id ?? sheets[0]?.id ?? null,
    };
  }

  async patchWorkspace(
    id: number,
    patch: (settings: JsonObject) => JsonObject,
    action: string,
    extra?: { slug?: string },
  ) {
    // One writer at a time: each save rewrites the settings and the whole team edits them.
    const saved = await this.writeWorkspace(this.store, id, patch, extra);
    return this.announceWorkspace(saved, action);
  }

  /** The write of `patchWorkspace` alone, for a caller that has its own transaction. */
  async writeWorkspace(
    store: ProductStore,
    id: number,
    patch: (settings: JsonObject) => JsonObject,
    extra?: { slug?: string },
  ) {
    const saved = await store.workspaces.rewrite(id, (current) => ({
      ...(extra?.slug !== undefined ? { slug: extra.slug } : {}),
      settings: patch(asObject(current.settings)),
      updatedAt: new Date(),
    }));
    if (!saved) throw DomainError.notFound('Workspace not found');
    return saved;
  }

  /** Audits and publishes a change once it is committed. */
  async announceWorkspace({ before, updated }: Rewrite<WorkspaceRow>, action: string) {
    const id = before.id;
    await this.audit({ action, entityType: 'team_workspace', entityId: String(id), before, after: updated });
    const visible = updated && await this.visibleWorkspace(updated);
    await this.store.emit({
      aggregateType: 'team-workspace',
      aggregateId: String(id),
      type: 'team-workspace.updated',
      payload: visible,
      metadata: { room: `team-workspace:${id}`, team_id: before.team_id },
    });
    return visible;
  }
}
