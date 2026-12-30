import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { type AuditRecorder } from '@osutourney/audit';
import type {
  UpsertTeamSheetCommentDto,
  UpsertTeamSheetComfortDto,
  UpsertTeamSheetDto,
  UpsertTeamSheetLineupEntryDto,
  UpsertTeamSheetMarkDto,
  UpsertTeamSheetVoteDto,
} from '@osutourney/contracts/features';
import { teamSheets, teamWorkspaces, type DbPair } from '@osutourney/database';
import { eq, inArray } from 'drizzle-orm';
import {
  appendMetaListItem,
  asArray,
  asObject,
  patchSheetContent,
  sheetFieldList,
  upsertComfortEntry,
  upsertCommentEntry,
  upsertLineupEntry,
  upsertMarkEntry,
  upsertVoteEntry,
  type JsonObject,
  type TeamSheetListField,
} from '../team-sheet-fields.js';
import { keepHiddenEntries, sheetMappoolId, visibleSheetContent, visibleSheetList } from '../sheet-visibility.js';
import type { SheetStore } from './sheet-store.js';
import type { WorkspaceStore } from '../workspaces/workspace-store.js';
import type { ProductLookups } from '../product-lookups.js';

/** What a team reads and edits on its sheet. */
export class TeamSheetEditing {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly sheets: SheetStore,
    private readonly store: WorkspaceStore,
    private readonly lookups: ProductLookups,
  ) {}

  async upsertTeamSheet(team_id: number, name: string, input: UpsertTeamSheetDto) {
    const sheet = await this.sheets.ensureTeamSheet(team_id, name);
    const { before, updated } = await this.sheets.updateSheetContent(sheet.id, (content) => ({
      ...content,
      ...(input.lineup ? { lineup: input.lineup } : {}),
      ...(input.comforts !== undefined ? { comforts: input.comforts } : {}),
      ...(input.votes ? { votes: input.votes } : {}),
      ...(input.marks ? { marks: input.marks } : {}),
      ...(input.comments ? { comments: input.comments } : {}),
      ...(input.scores ? { scores: input.scores } : {}),
      meta: { ...asObject(content.meta), ...input.meta },
    }), input.published === undefined ? {} : { published: input.published });
    await this.audit({ action: 'team_sheet.upsert', entityType: 'team_sheet', entityId: String(sheet.id), before, after: updated });
    await this.sheets.emitSheetEvent(sheet.id, team_id, 'team-sheet.updated', updated, updated?.version ?? before.version + 1);
    return updated;
  }

  async getTeamSheet(id: number) {
    const [sheet] = await this.db.dbRead.select().from(teamSheets).where(eq(teamSheets.id, id)).limit(1);
    if (!sheet) throw DomainError.notFound('Team sheet not found');
    await this.assertPublishedPool(sheet);
    const team = await this.lookups.sources.team(this.db.dbRead, sheet.team_id);
    const workspace = team
      ? await this.db.dbRead.select().from(teamWorkspaces).where(eq(teamWorkspaces.team_id, team.id)).limit(1)
        .then((rows) => rows[0] ?? null)
      : null;
    if (workspace) await this.store.normalizeWorkspaceIfNeeded(workspace.id);
    const [fresh] = await this.db.dbRead.select().from(teamSheets).where(eq(teamSheets.id, id)).limit(1);
    return {
      ...(fresh ?? sheet),
      edition_id: team?.edition_id ?? null,
      team_name: team?.name ?? null,
      workspace_id: workspace?.id ?? null,
      standalone: team?.edition_id == null
        && (team?.source === 'workspace' || team?.source === 'legacy-workspace'),
    };
  }

  /** A sheet made for a mappool does not exist for the team while that pool is not published. */
  private async assertPublishedPool(sheet: { name: string; content: unknown }) {
    const mappool_id = sheetMappoolId(sheet);
    if (mappool_id == null) return;
    const pool = await this.lookups.sources.mappool(this.db.dbRead, mappool_id);
    if (pool && !pool.published) throw DomainError.notFound('Team sheet not found');
  }

  /** The sheet as its page shows it: published maps only, with the people behind the ids. */
  async viewTeamSheet(id: number) {
    const sheet = await this.getTeamSheet(id);
    const [hidden, members] = await Promise.all([
      this.lookups.hiddenFrom(sheet.edition_id), this.lookups.teamMembers(sheet.team_id),
    ]);
    return { ...sheet, content: visibleSheetContent(sheet.content, hidden), members };
  }

  async listEditionSheets(edition_id: number) {
    const teams = await this.lookups.sources.editionTeams(this.db.dbRead, edition_id);
    if (!teams.length) return [];
    const sheets = await this.db.dbRead.select().from(teamSheets)
      .where(inArray(teamSheets.team_id, teams.map((team) => team.id)));
    return sheets.flatMap((sheet) => {
      const team = teams.find((candidate) => candidate.id === sheet.team_id);
      return team ? [{ sheet, team }] : [];
    });
  }

  async getSheetField(id: number, field: TeamSheetListField) {
    const sheet = await this.getTeamSheet(id);
    const hidden = await this.lookups.hiddenFrom(sheet.edition_id);
    return asArray(visibleSheetList(sheetFieldList(asObject(sheet.content), field), hidden));
  }

  async patchSheetField(id: number, field: string, value: unknown) {
    return this.sheets.writeSheetContent(
      id,
      (content, hidden) => patchSheetContent(content, field, keepHiddenEntries(field, content[field], value, hidden)),
      `team_sheet.patch_${field}`,
    );
  }

  upsertSheetVote(id: number, input: UpsertTeamSheetVoteDto) {
    return this.sheets.writeSheetContent(id, (content) => upsertVoteEntry(content, input), 'team_sheet.upsert_vote');
  }

  upsertSheetMark(id: number, input: UpsertTeamSheetMarkDto) {
    return this.sheets.writeSheetContent(id, (content) => upsertMarkEntry(content, input), 'team_sheet.upsert_mark');
  }

  upsertSheetComment(id: number, input: UpsertTeamSheetCommentDto) {
    return this.sheets.writeSheetContent(id, (content) => upsertCommentEntry(content, input), 'team_sheet.upsert_comment');
  }

  upsertSheetComfort(id: number, input: UpsertTeamSheetComfortDto) {
    return this.sheets.writeSheetContent(id, (content) => upsertComfortEntry(content, input), 'team_sheet.upsert_comfort');
  }

  upsertSheetLineupEntry(id: number, input: UpsertTeamSheetLineupEntryDto) {
    return this.sheets.writeSheetContent(id, (content) => upsertLineupEntry(content, input), 'team_sheet.upsert_lineup');
  }

  async listSheetRounds(id: number) {
    const sheet = await this.getTeamSheet(id);
    const meta = asObject(asObject(sheet.content).meta);
    return Array.isArray(meta.rounds) ? meta.rounds : [];
  }

  async createSheetRound(id: number, item: JsonObject) {
    const result = await this.sheets.writeSheetContent(id, (content) => appendMetaListItem(content, 'rounds', item).content, 'team_sheet.create_round');
    const rounds = asObject(asObject(result?.content).meta).rounds;
    return Array.isArray(rounds) ? rounds[rounds.length - 1] : item;
  }

  async listSheetBeatmaps(id: number) {
    const sheet = await this.getTeamSheet(id);
    const meta = asObject(asObject(sheet.content).meta);
    return Array.isArray(meta.beatmaps) ? meta.beatmaps : [];
  }

  async createSheetBeatmap(id: number, item: JsonObject) {
    const result = await this.sheets.writeSheetContent(id, (content) => appendMetaListItem(content, 'beatmaps', item).content, 'team_sheet.create_beatmap');
    const maps = asObject(asObject(result?.content).meta).beatmaps;
    return Array.isArray(maps) ? maps[maps.length - 1] : item;
  }

  async setReaders(id: number, readers: number[]) {
    return this.patchSheetMeta(id, { readers }, 'team_sheet.set_readers');
  }

  async createJoinLink(id: number) {
    const token = randomBytes(24).toString('base64url');
    const sheet = await this.patchSheetMeta(id, { joinToken: token }, 'team_sheet.create_join_link');
    return { sheet, token };
  }

  private async patchSheetMeta(id: number, meta: JsonObject, action: string) {
    return this.sheets.writeSheetContent(id, (content) => ({
      ...content,
      meta: { ...asObject(content.meta), ...meta },
    }), action);
  }
}
