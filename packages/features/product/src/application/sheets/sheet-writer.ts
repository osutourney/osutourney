import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type { MappoolRow } from '../../stores.js';
import type { ProductStore } from '../../stores.js';
import { asObject, type JsonObject } from '../../domain/sheets/team-sheet-fields.js';
import { sheetMappoolId, visibleSheetContent, type HiddenFromTeams } from '../../domain/sheets/sheet-visibility.js';
import type { ProductLookups } from '../product-lookups.js';

/** Creating, linking and writing team sheets. */
export class SheetWriter {
  constructor(
    private readonly store: ProductStore,
    private readonly audit: AuditRecorder,
    private readonly lookups: ProductLookups,
  ) {}

  async ensureTeamSheet(team_id: number, name = 'default') {
    const existing = await this.store.sheets.named(team_id, name);
    if (existing) return existing;
    const created = await this.store.sheets.insert({ team_id, name });
    if (!created) throw new Error('Team sheet could not be created');
    await this.audit({ action: 'team_sheet.ensure', entityType: 'team_sheet', entityId: String(created.id), after: created });
    return created;
  }

  async ensureTeamSheetFromRound(team_id: number, round_id: number) {
    const team = await this.lookups.team(team_id);
    const mappool = await this.lookups.resolveRoundMappool(round_id);
    if (!mappool?.published) throw DomainError.invalid('Round has no published mappool');
    if (mappool.edition_id !== team.edition_id) throw DomainError.invalid('Mappool does not belong to team edition');

    return this.linkSheetToMappool(team_id, mappool, round_id);
  }

  /** The sheet of a published mappool, tied to its round when it has one. */
  private async linkSheetToMappool(
    team_id: number, mappool: MappoolRow, round_id: number | null,
  ) {
    const sheet = await this.ensureTeamSheet(team_id, String(mappool.id));
    const { before, updated } = await this.updateSheetContent(sheet.id, (content) => {
      const meta = asObject(content.meta);
      const linked = new Set<number>([
        ...(Array.isArray(meta.linkedRoundIds)
          ? meta.linkedRoundIds.filter((value): value is number => typeof value === 'number')
          : []),
        ...(typeof meta.round_id === 'number' ? [meta.round_id] : []),
        ...(round_id == null ? [] : [round_id]),
      ]);
      return {
        ...content,
        meta: {
          ...meta,
          mappool_id: mappool.id,
          mappoolName: mappool.name,
          mappoolIsVisible: mappool.published,
          ...(round_id == null ? {} : { round_id, linkedRoundIds: [...linked] }),
          status: mappool.published ? 'open' : 'closed',
        },
      };
    });
    await this.audit({
      action: 'team_sheet.link_mappool',
      entityType: 'team_sheet',
      entityId: String(sheet.id),
      before,
      after: updated,
    });
    return updated ?? sheet;
  }

  async syncTeamSheetsForTeam(team_id: number) {
    const team = await this.lookups.team(team_id);
    if (team.edition_id == null) return [];
    const pools = await this.lookups.publishedMappools(team.edition_id);
    const ensured = [];
    for (const pool of pools) {
      ensured.push(await this.linkSheetToMappool(team_id, pool, pool.round_id));
    }
    await this.audit({
      action: 'team_sheet.sync_for_team',
      entityType: 'team',
      entityId: String(team_id),
      after: { count: ensured.length },
    });
    return ensured;
  }

  /** Sheets a team can open: those of a mappool only while it is published. */
  async listTeamSheets(team_id: number, hidden?: HiddenFromTeams) {
    const [sheets, notPublic] = await Promise.all([
      this.store.sheets.ofTeam(team_id),
      hidden ?? this.lookups.hiddenFromTeam(team_id),
    ]);
    return sheets
      .filter((sheet) => !notPublic.mappools.has(sheetMappoolId(sheet) ?? NaN))
      .map((sheet) => ({ ...sheet, content: visibleSheetContent(sheet.content, notPublic) }));
  }

  /** One writer at a time per sheet: several members edit it at once and each save rewrites the content. */
  async updateSheetContent(
    id: number,
    patch: (content: JsonObject) => JsonObject,
    extra: { published?: boolean } = {},
  ) {
    const saved = await this.store.sheets.rewrite(id, (before) => ({
      content: patch(asObject(before.content)),
      ...extra,
      version: before.version + 1,
      updatedAt: new Date(),
    }));
    if (!saved) throw DomainError.notFound('Team sheet not found');
    return saved;
  }

  async writeSheetContent(
    id: number,
    patch: (content: JsonObject, hidden: HiddenFromTeams) => JsonObject,
    action: string,
  ) {
    const sheet = await this.store.sheets.teamOf(id);
    if (!sheet) throw DomainError.notFound('Team sheet not found');
    const hidden = await this.lookups.hiddenFromTeam(sheet.team_id);
    const { before, updated } = await this.updateSheetContent(id, (content) => patch(content, hidden));
    await this.audit({ action, entityType: 'team_sheet', entityId: String(id), before, after: updated });
    const visible = updated && { ...updated, content: visibleSheetContent(updated.content, hidden) };
    await this.emitSheetEvent(id, before.team_id, 'team-sheet.updated', visible, updated?.version ?? before.version + 1);
    return visible;
  }

  emitSheetEvent(id: number, team_id: number, type: string, payload: unknown, version: number) {
    return this.store.emit({
      aggregateType: 'team-sheet', aggregateId: String(id), type, version,
      payload, metadata: { room: `team-sheet:${id}`, team_id },
    });
  }
}
