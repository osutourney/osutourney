import { DomainError } from '@osutourney/domain-kit';
import { emitDomainEvent, type AuditRecorder } from '@osutourney/audit';
import { editions, teams, teamWorkspaces, tournaments, type DbPair } from '@osutourney/database';
import { eq } from 'drizzle-orm';
import { asObject, type JsonObject } from '../team-sheet-fields.js';
import { needsWorkspaceRoundsNormalization, normalizeWorkspaceRounds } from '../workspace-rounds-normalize.js';
import { visibleWorkspaceSettings } from '../sheet-visibility.js';
import type { ProductLookups } from '../product-lookups.js';
import type { SheetStore } from '../sheets/sheet-store.js';

/** Reading and writing a workspace with everything it shows. */
export class WorkspaceStore {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly lookups: ProductLookups,
    private readonly sheets: SheetStore,
  ) {}

  async visibleWorkspace(workspace: typeof teamWorkspaces.$inferSelect) {
    const hidden = await this.lookups.hiddenFromTeam(workspace.team_id);
    return { ...workspace, settings: visibleWorkspaceSettings(workspace.settings, hidden) };
  }

  async normalizeWorkspaceIfNeeded(id: number) {
    const workspace = await this.lookups.workspace(id);
    if (!needsWorkspaceRoundsNormalization(workspace.settings)) {
      return { workspace, sheet: null as Awaited<ReturnType<SheetStore['ensureTeamSheet']>> | null, changed: false };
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
  async viewWorkspace(workspace: typeof teamWorkspaces.$inferSelect) {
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
    workspace: typeof teamWorkspaces.$inferSelect,
    teamRow?: typeof teams.$inferSelect | null,
  ) {
    const team = teamRow ?? await this.lookups.team(workspace.team_id);
    const settings = asObject(workspace.settings);
    let tournament_name: string | null = null;
    let editionName: string | null = null;
    let gamemode: string | null = null;
    const editionId = team.edition_id
      ?? (typeof settings.edition_id === 'number' ? settings.edition_id : null);
    if (editionId != null) {
      const [edition] = await this.db.dbRead.select({
        id: editions.id,
        name: editions.name,
        gamemode: editions.gamemode,
        tournamentName: tournaments.name,
      })
        .from(editions)
        .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
        .where(eq(editions.id, editionId))
        .limit(1);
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
    const { before, updated } = await this.db.dbWrite.transaction(async (tx) => {
      const [current] = await tx.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).for('update').limit(1);
      if (!current) throw DomainError.notFound('Workspace not found');
      const [saved] = await tx.update(teamWorkspaces)
        .set({
          ...(extra?.slug !== undefined ? { slug: extra.slug } : {}),
          settings: patch(asObject(current.settings)),
          updatedAt: new Date(),
        })
        .where(eq(teamWorkspaces.id, id)).returning();
      return { before: current, updated: saved };
    });
    await this.audit({ action, entityType: 'team_workspace', entityId: String(id), before, after: updated });
    const visible = updated && await this.visibleWorkspace(updated);
    await emitDomainEvent(this.db.dbWrite, {
      aggregateType: 'team-workspace',
      aggregateId: String(id),
      type: 'team-workspace.updated',
      payload: visible,
      metadata: { room: `team-workspace:${id}`, team_id: before.team_id },
    });
    return visible;
  }
}
