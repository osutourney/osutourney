import { randomBytes } from 'node:crypto';
import { DomainError } from '@osutourney/domain-kit';
import { emitDomainEvent, type AuditRecorder } from '@osutourney/audit';
import type {
  AddWorkspaceOsuBeatmapDto,
  CreateScheduleRequestDto,
  CreateStandaloneWorkspaceDto,
  UpsertDayOverrideDto,
  UpsertTeamSheetCommentDto,
  UpsertTeamSheetComfortDto,
  UpsertTeamSheetDto,
  UpsertTeamSheetLineupEntryDto,
  UpsertTeamSheetMarkDto,
  UpsertTeamSheetVoteDto,
  UpsertWeeklyAvailabilityDto,
  UpsertWorkspaceRoundDto,
  UpsertWorkspaceSheetDto,
  UpdateWorkspaceRoundBeatmapDto,
} from '@osutourney/contracts';
import {
  beatmaps,
  divisions,
  editions,
  lobbies,
  mappools,
  phases,
  scheduleRequests,
  teams,
  teamInvites,
  teamSheets,
  teamWorkspaces,
  players,
  rounds,
  tournaments,
  userAvailabilities,
  users,
  type DbPair,
} from '@osutourney/database';
import { isRoundActive, normalizeTeamFormationMode, noticeLanguage, osuMatchPayloadSchema, rosterBlock } from '@osutourney/contracts';
import { getTableColumns, and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  aggregateTeamCalendarCells,
  buildUserCalendarCells,
  dateOverridesMap,
  mergeSlots,
  mergeWeeklySlots,
  resolveIntlTimeZone,
  weeklyFromRecurrence,
  type TimedSlot,
  type WeeklyAvailabilitySlot,
} from './availability-resolve.js';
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
} from './team-sheet-fields.js';
import {
  generateLineupForBeatmap,
  lineupCandidates,
} from './team-sheet-lineup.js';
import {
  needsWorkspaceRoundsNormalization,
  normalizeWorkspaceRounds,
} from './workspace-rounds-normalize.js';
import {
  keepHiddenEntries,
  NOTHING_HIDDEN,
  sheetMappoolId,
  visibleSheetContent,
  visibleSheetList,
  visibleWorkspaceSettings,
  type HiddenFromTeams,
} from './sheet-visibility.js';
import { proposalNode, resolveProposalNode, scheduleNode } from './match-proposal.js';
import {
  isQualifierRound,
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
  updateLobbyTeams,
} from './qualifier-lobby-membership.js';

export {
  aggregateTeamCalendarCells,
  buildUserCalendarCells,
  mergeWeeklySlots,
  teamCellColor,
} from './availability-resolve.js';
export type {
  AvailabilityCell,
  AvailabilityStatus,
  TeamCellColor,
  TimedSlot,
  WeeklyAvailabilitySlot,
} from './availability-resolve.js';
export type { JsonObject } from './team-sheet-fields.js';
export {
  patchSheetContent,
  upsertComfortEntry,
  upsertVoteEntry,
} from './team-sheet-fields.js';
export {
  generateLineupForBeatmap,
  rankLineupCandidates,
} from './team-sheet-lineup.js';
export {
  needsWorkspaceRoundsNormalization,
  normalizeWorkspaceRounds,
} from './workspace-rounds-normalize.js';
export {
  findQualifierLobbyContainingTeam,
  isQualifierRound,
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
} from './qualifier-lobby-membership.js';

export function lobbySchedulePatch(type: string, payload: unknown): { lobby_id: number; scheduledAt: Date } | undefined {
  const value = asObject(payload);
  if (type !== 'qualifier_propose_lobby' || typeof value.schedule_at !== 'string') return;
  const lobbyRaw = value.lobby_id;
  const lobby_id = typeof lobbyRaw === 'number' ? lobbyRaw
    : (typeof lobbyRaw === 'string' && /^\d+$/.test(lobbyRaw) ? Number(lobbyRaw) : NaN);
  if (!Number.isFinite(lobby_id) || lobby_id <= 0) return;
  const scheduledAt = new Date(value.schedule_at);
  if (Number.isNaN(scheduledAt.getTime())) throw DomainError.invalid('Invalid schedule_at');
  return { lobby_id, scheduledAt };
}

export type WorkspaceInviteNotifier = (input: {
  user_id: number;
  discord_id: string | null;
  edition_id: number | null;
  editionName: string | null;
  teamName: string;
  inviteUrl?: string;
}) => Promise<void>;

function slugifyWorkspaceName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'sheet';
}

function shortNameFromWorkspace(name: string): string {
  const compact = name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
  return compact || 'SHEET';
}

/** Past every id in use, so a new round never inherits the maps or notes of a deleted one. */
function nextRoundId(settings: JsonObject): number {
  const used = [
    ...asArray(settings.rounds).map((entry) => Number(asObject(entry).round_id)),
    ...[settings.roundBeatmaps, settings.roundBeatmapDetails, settings.prep]
      .flatMap((value) => Object.keys(asObject(value)).map(Number)),
  ].filter((value) => Number.isInteger(value));
  return Math.max(0, ...used) + 1;
}

export class ProductService {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly inviteNotifier?: WorkspaceInviteNotifier,
  ) {}

  async ensureTeamSheet(team_id: number, name = 'default') {
    const [existing] = await this.db.dbRead.select().from(teamSheets)
      .where(and(eq(teamSheets.team_id, team_id), eq(teamSheets.name, name))).limit(1);
    if (existing) return existing;
    const [created] = await this.db.dbWrite.insert(teamSheets).values({ team_id, name }).returning();
    if (!created) throw new Error('Team sheet could not be created');
    await this.audit({ action: 'team_sheet.ensure', entityType: 'team_sheet', entityId: String(created.id), after: created });
    return created;
  }

  async ensureTeamSheetFromRound(team_id: number, round_id: number) {
    const team = await this.team(team_id);
    const mappool = await this.resolveRoundMappool(round_id);
    if (!mappool?.published) throw DomainError.invalid('Round has no published mappool');
    if (mappool.edition_id !== team.edition_id) throw DomainError.invalid('Mappool does not belong to team edition');

    return this.linkSheetToMappool(team_id, mappool, round_id);
  }

  /** The sheet of a published mappool, tied to its round when it has one. */
  private async linkSheetToMappool(
    team_id: number, mappool: typeof mappools.$inferSelect, round_id: number | null,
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
    const team = await this.team(team_id);
    if (team.edition_id == null) return [];
    const pools = await this.db.dbRead.select().from(mappools).where(and(eq(mappools.edition_id, team.edition_id), eq(mappools.published, true)));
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

  /** What the team's edition keeps private right now; nothing for an independent team. */
  private async hiddenFrom(edition_id: number | null): Promise<HiddenFromTeams> {
    if (edition_id == null) return NOTHING_HIDDEN;
    const [roundRows, poolRows] = await Promise.all([
      this.db.dbRead.select({ id: rounds.id, settings: rounds.settings }).from(rounds)
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .where(or(eq(divisions.edition_id, edition_id), eq(phases.edition_id, edition_id))),
      this.db.dbRead.select({ mappool_id: mappools.id, beatmap_id: beatmaps.id }).from(mappools)
        .leftJoin(beatmaps, eq(beatmaps.mappool_id, mappools.id))
        .where(and(eq(mappools.edition_id, edition_id), eq(mappools.published, false))),
    ]);
    return {
      rounds: new Set(roundRows.filter((row) => !isRoundActive(row.settings)).map((row) => row.id)),
      mappools: new Set(poolRows.map((row) => row.mappool_id)),
      beatmaps: new Set(poolRows.flatMap((row) => row.beatmap_id == null ? [] : [row.beatmap_id])),
    };
  }

  private async hiddenFromTeam(team_id: number) {
    return this.hiddenFrom((await this.team(team_id)).edition_id);
  }

  private async visibleWorkspace(workspace: typeof teamWorkspaces.$inferSelect) {
    const hidden = await this.hiddenFromTeam(workspace.team_id);
    return { ...workspace, settings: visibleWorkspaceSettings(workspace.settings, hidden) };
  }

  /** Published mappools of an edition, to pick or match maps from. */
  private publishedMappools(edition_id: number) {
    return this.db.dbRead.select({ id: mappools.id }).from(mappools)
      .where(and(eq(mappools.edition_id, edition_id), eq(mappools.published, true)));
  }

  /** Empty when none of the asked maps is on this sheet or the team has no roster. */
  async generateLineups(sheetId: number, input: { beatmap_id?: number; rosterCap?: number } = {}) {
    const sheet = await this.getTeamSheet(sheetId);
    const content = asObject(sheet.content);
    const onSheet = await this.sheetBeatmaps(sheet);
    const selected = input.beatmap_id ? onSheet.filter((map) => map.id === input.beatmap_id) : onSheet;
    if (!selected.length) return [];

    const roster = await this.db.dbRead.select({
      player_id: players.id,
      user_id: players.user_id,
      name: users.username,
    }).from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .where(eq(players.team_id, sheet.team_id))
      .orderBy(asc(players.id));
    if (!roster.length) return [];

    const [edition] = await this.db.dbRead.select({ teamSize: editions.teamSize })
      .from(editions)
      .innerJoin(teams, eq(teams.edition_id, editions.id))
      .where(eq(teams.id, sheet.team_id))
      .limit(1);
    const rosterCap = input.rosterCap ?? edition?.teamSize ?? 4;
    const comforts = sheetFieldList(content, 'comforts');
    // Legacy sheets kept scores under `meta.scores`; new sheets use top-level `scores`.
    const scores = sheetFieldList(content, 'scores').length
      ? sheetFieldList(content, 'scores')
      : asArray(asObject(content.meta).scores);

    const generated = selected.map((map) => {
      const lineup = generateLineupForBeatmap(
        map.id,
        lineupCandidates(roster, map.id, comforts, scores),
        rosterCap,
      );
      return {
        beatmap_id: map.id,
        beatmapSlot: map.slot,
        beatmapTitle: map.title ?? map.slot,
        beatmapArtistName: map.artist ?? undefined,
        beatmapIndex: String(map.index),
        starter_player_ids: lineup.starterPlayerIds,
        starter_player_names: lineup.starterPlayerNames,
        substitute_player_ids: lineup.substitutePlayerIds,
        substitute_player_names: lineup.substitutePlayerNames,
      };
    });
    await this.writeSheetContent(
      sheet.id,
      (current) => generated.reduce<JsonObject>((next, entry) => upsertLineupEntry(next, entry), current),
      'team_sheet.generate_lineups',
    );
    return generated;
  }

  /** Edition maps this sheet covers: its own mappool, else the ones added to the team's rounds. */
  private async sheetBeatmaps(sheet: { name: string; team_id: number; content: unknown }) {
    const mappool_id = sheetMappoolId(sheet);
    if (mappool_id !== null) {
      return this.db.dbRead.select().from(beatmaps)
        .where(eq(beatmaps.mappool_id, mappool_id))
        .orderBy(asc(beatmaps.index));
    }
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, sheet.team_id)).limit(1);
    return this.editionRoundBeatmaps(sheet.team_id, workspace?.settings);
  }

  /** Maps added to the team's rounds from published mappools of its edition; none for an independent team. */
  private async editionRoundBeatmaps(team_id: number, settings: unknown) {
    const ids = Object.values(asObject(asObject(settings).roundBeatmaps)).flatMap(asArray)
      .map(Number).filter((value) => Number.isInteger(value) && value > 0);
    if (!ids.length) return [];
    const team = await this.team(team_id);
    if (team.edition_id == null) return [];
    return this.db.dbRead.select().from(beatmaps)
      .where(and(
        inArray(beatmaps.id, [...new Set(ids)]),
        inArray(beatmaps.mappool_id, this.publishedMappools(team.edition_id)),
      ))
      .orderBy(asc(beatmaps.index));
  }

  private async resolveRoundMappool(round_id: number) {
    const [round] = await this.db.dbRead.select().from(rounds).where(eq(rounds.id, round_id)).limit(1);
    if (!round) throw DomainError.notFound('Round not found');
    const settings = asObject(round.settings);
    const rawPoolId = settings.mappool_id ?? settings.mappoolId;
    const mappoolId = typeof rawPoolId === 'number' ? rawPoolId : Number(rawPoolId);
    if (Number.isFinite(mappoolId) && mappoolId > 0) {
      const [byId] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
      if (byId) return byId;
    }
    const [byRound] = await this.db.dbRead.select().from(mappools)
      .where(eq(mappools.round_id, round_id)).limit(1);
    return byRound;
  }

  async upsertTeamSheet(team_id: number, name: string, input: UpsertTeamSheetDto) {
    const sheet = await this.ensureTeamSheet(team_id, name);
    const { before, updated } = await this.updateSheetContent(sheet.id, (content) => ({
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
    await this.emitSheetEvent(sheet.id, team_id, 'team-sheet.updated', updated, updated?.version ?? before.version + 1);
    return updated;
  }

  async getTeamSheet(id: number) {
    const [sheet] = await this.db.dbRead.select().from(teamSheets).where(eq(teamSheets.id, id)).limit(1);
    if (!sheet) throw DomainError.notFound('Team sheet not found');
    await this.assertPublishedPool(sheet);
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, sheet.team_id)).limit(1);
    const workspace = team
      ? await this.db.dbRead.select().from(teamWorkspaces).where(eq(teamWorkspaces.team_id, team.id)).limit(1)
        .then((rows) => rows[0] ?? null)
      : null;
    if (workspace) await this.normalizeWorkspaceIfNeeded(workspace.id);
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
    const [pool] = await this.db.dbRead.select({ published: mappools.published }).from(mappools)
      .where(eq(mappools.id, mappool_id)).limit(1);
    if (pool && !pool.published) throw DomainError.notFound('Team sheet not found');
  }

  /** The sheet as its page shows it: published maps only, with the people behind the ids. */
  async viewTeamSheet(id: number) {
    const sheet = await this.getTeamSheet(id);
    const [hidden, members] = await Promise.all([
      this.hiddenFrom(sheet.edition_id), this.teamMembers(sheet.team_id),
    ]);
    return { ...sheet, content: visibleSheetContent(sheet.content, hidden), members };
  }

  /** Workspace members plus the edition roster, once each; only the latter have a `player_id`. */
  private async teamMembers(team_id: number) {
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    const settings = asObject(workspace?.settings);
    const roster = await this.db.dbRead.select({ player_id: players.id, user_id: players.user_id })
      .from(players).where(eq(players.team_id, team_id));
    const playerByUser = new Map(roster.map((row) => [row.user_id, row.player_id]));
    const ids = [...new Set([
      ...asArray(settings.members ?? settings.member_user_ids).map(Number),
      ...playerByUser.keys(),
    ])].filter((value): value is number => Number.isInteger(value) && Number(value) > 0);
    if (!ids.length) return [];
    const rows = await this.db.dbRead.select({ id: users.id, name: users.username, avatar: users.avatarUrl })
      .from(users).where(inArray(users.id, ids)).orderBy(asc(users.username));
    return rows.map((row) => ({
      user_id: row.id,
      player_id: playerByUser.get(row.id) ?? null,
      name: row.name,
      avatar: row.avatar,
    }));
  }

  /** Sheets a team can open: those of a mappool only while it is published. */
  async listTeamSheets(team_id: number, hidden?: HiddenFromTeams) {
    const [sheets, notPublic] = await Promise.all([
      this.db.dbRead.select().from(teamSheets).where(eq(teamSheets.team_id, team_id)),
      hidden ?? this.hiddenFromTeam(team_id),
    ]);
    return sheets
      .filter((sheet) => !notPublic.mappools.has(sheetMappoolId(sheet) ?? NaN))
      .map((sheet) => ({ ...sheet, content: visibleSheetContent(sheet.content, notPublic) }));
  }

  listEditionSheets(edition_id: number) {
    return this.db.dbRead.select({ sheet: teamSheets, team: teams }).from(teamSheets)
      .innerJoin(teams, eq(teamSheets.team_id, teams.id)).where(eq(teams.edition_id, edition_id));
  }

  async getSheetField(id: number, field: TeamSheetListField) {
    const sheet = await this.getTeamSheet(id);
    const hidden = await this.hiddenFrom(sheet.edition_id);
    return asArray(visibleSheetList(sheetFieldList(asObject(sheet.content), field), hidden));
  }

  async patchSheetField(id: number, field: string, value: unknown) {
    return this.writeSheetContent(
      id,
      (content, hidden) => patchSheetContent(content, field, keepHiddenEntries(field, content[field], value, hidden)),
      `team_sheet.patch_${field}`,
    );
  }

  upsertSheetVote(id: number, input: UpsertTeamSheetVoteDto) {
    return this.writeSheetContent(id, (content) => upsertVoteEntry(content, input), 'team_sheet.upsert_vote');
  }

  upsertSheetMark(id: number, input: UpsertTeamSheetMarkDto) {
    return this.writeSheetContent(id, (content) => upsertMarkEntry(content, input), 'team_sheet.upsert_mark');
  }

  upsertSheetComment(id: number, input: UpsertTeamSheetCommentDto) {
    return this.writeSheetContent(id, (content) => upsertCommentEntry(content, input), 'team_sheet.upsert_comment');
  }

  upsertSheetComfort(id: number, input: UpsertTeamSheetComfortDto) {
    return this.writeSheetContent(id, (content) => upsertComfortEntry(content, input), 'team_sheet.upsert_comfort');
  }

  upsertSheetLineupEntry(id: number, input: UpsertTeamSheetLineupEntryDto) {
    return this.writeSheetContent(id, (content) => upsertLineupEntry(content, input), 'team_sheet.upsert_lineup');
  }

  async listSheetRounds(id: number) {
    const sheet = await this.getTeamSheet(id);
    const meta = asObject(asObject(sheet.content).meta);
    return Array.isArray(meta.rounds) ? meta.rounds : [];
  }

  async createSheetRound(id: number, item: JsonObject) {
    const result = await this.writeSheetContent(id, (content) => appendMetaListItem(content, 'rounds', item).content, 'team_sheet.create_round');
    const rounds = asObject(asObject(result?.content).meta).rounds;
    return Array.isArray(rounds) ? rounds[rounds.length - 1] : item;
  }

  async listSheetBeatmaps(id: number) {
    const sheet = await this.getTeamSheet(id);
    const meta = asObject(asObject(sheet.content).meta);
    return Array.isArray(meta.beatmaps) ? meta.beatmaps : [];
  }

  async createSheetBeatmap(id: number, item: JsonObject) {
    const result = await this.writeSheetContent(id, (content) => appendMetaListItem(content, 'beatmaps', item).content, 'team_sheet.create_beatmap');
    const maps = asObject(asObject(result?.content).meta).beatmaps;
    return Array.isArray(maps) ? maps[maps.length - 1] : item;
  }

  /**
   * Import a normalized osu! match into a team sheet. Players are matched by
   * `users.osu_id`; beatmaps by `beatmaps.osu_beatmap_id` or sheet metadata.
   * Rows live in top-level `content.scores` so `generateLineups` can use them.
   */
  async importTeamSheetScores(
    id: number,
    input: {
      payload: unknown;
      replace?: boolean;
      beatmapIds?: number[];
      osuMatchUrl?: string | null;
    },
  ) {
    const sheet = await this.getTeamSheet(id);
    const parsed = osuMatchPayloadSchema.parse(input.payload);
    const content = asObject(sheet.content);
    const meta = asObject(content.meta);

    const osuBeatmapIds = parsed.games
      .map((game) => (game.beatmap_id == null ? NaN : Number(game.beatmap_id)))
      .filter((value) => Number.isFinite(value));
    const dbBeatmaps = osuBeatmapIds.length
      ? await this.db.dbRead.select({ id: beatmaps.id, osuBeatmapId: beatmaps.osuBeatmapId })
        .from(beatmaps).where(and(
          inArray(beatmaps.osuBeatmapId, osuBeatmapIds),
          sheet.edition_id == null
            ? undefined
            : inArray(beatmaps.mappool_id, this.publishedMappools(sheet.edition_id)),
        ))
      : [];
    const beatmapByOsu = new Map<string, number>();
    for (const map of dbBeatmaps) beatmapByOsu.set(String(map.osuBeatmapId), map.id);
    for (const item of asArray(meta.beatmaps).map((entry) => asObject(entry))) {
      const osuId = item.osuBeatmapId ?? item.osu_beatmap_id ?? item.osuId ?? item.osu_id;
      const localId = item.beatmap_id ?? item.id;
      if (osuId != null && typeof localId === 'number') beatmapByOsu.set(String(osuId), localId);
    }
    const fallbackBeatmapId = input.beatmapIds?.length === 1 ? input.beatmapIds[0] : undefined;

    const teamPlayers = await this.db.dbRead.select({
      player_id: players.id,
      user_id: users.id,
      osuId: users.osuId,
    })
      .from(players)
      .innerJoin(users, eq(players.user_id, users.id))
      .where(eq(players.team_id, sheet.team_id));
    const playerByOsu = new Map<string, { player_id: number; user_id: number }>();
    for (const entry of teamPlayers) {
      if (entry.osuId) playerByOsu.set(String(entry.osuId), { player_id: entry.player_id, user_id: entry.user_id });
    }

    if (sheet.standalone) await this.addIndependentMatches(sheet.team_id, playerByOsu, beatmapByOsu);

    const imported: JsonObject[] = [];
    let skipped = 0;
    for (const game of parsed.games) {
      const gameOsuBeatmapId = game.beatmap_id == null ? null : String(game.beatmap_id);
      const beatmap_id = (gameOsuBeatmapId ? beatmapByOsu.get(gameOsuBeatmapId) : undefined) ?? fallbackBeatmapId;
      for (const score of game.scores) {
        const member = playerByOsu.get(score.user_id);
        if (!member || imported.length >= 2000) {
          skipped += 1;
          continue;
        }
        imported.push({
          player_id: member.player_id,
          user_id: member.user_id,
          ...(typeof beatmap_id === 'number' ? { beatmap_id } : {}),
          ...(gameOsuBeatmapId ? { osu_beatmap_id: gameOsuBeatmapId } : {}),
          score: score.score,
          accuracy: score.accuracy ?? null,
          max_combo: score.max_combo ?? null,
          mods: score.mods ?? [],
          statistics: score.statistics ?? {},
          osu_user_id: score.user_id,
          game_id: String(game.id),
          importedAt: new Date().toISOString(),
        });
      }
    }

    const updated = await this.writeSheetContent(id, (current) => ({
      ...current,
      scores: [...(input.replace ? [] : sheetFieldList(current, 'scores')), ...imported],
      meta: {
        ...asObject(current.meta),
        osuMatchId: String(parsed.match.id),
        ...(input.osuMatchUrl ? { osuMatchUrl: input.osuMatchUrl } : {}),
      },
    }), 'team_sheet.import_osu_scores');

    return {
      sheet: updated,
      games: parsed.games.length,
      imported: imported.length,
      skipped,
      osuMatchId: String(parsed.match.id),
      osuMatchUrl: input.osuMatchUrl ?? null,
    };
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
    return this.writeSheetContent(id, (content) => ({
      ...content,
      meta: { ...asObject(content.meta), ...meta },
    }), action);
  }

  /** One writer at a time per sheet: several members edit it at once and each save rewrites the content. */
  private updateSheetContent(
    id: number,
    patch: (content: JsonObject) => JsonObject,
    extra: { published?: boolean } = {},
  ) {
    return this.db.dbWrite.transaction(async (tx) => {
      const [before] = await tx.select().from(teamSheets).where(eq(teamSheets.id, id)).for('update').limit(1);
      if (!before) throw DomainError.notFound('Team sheet not found');
      const [updated] = await tx.update(teamSheets).set({
        content: patch(asObject(before.content)),
        ...extra,
        version: before.version + 1,
        updatedAt: new Date(),
      }).where(eq(teamSheets.id, id)).returning();
      return { before, updated };
    });
  }

  private async writeSheetContent(
    id: number,
    patch: (content: JsonObject, hidden: HiddenFromTeams) => JsonObject,
    action: string,
  ) {
    const [sheet] = await this.db.dbRead.select({ team_id: teamSheets.team_id }).from(teamSheets)
      .where(eq(teamSheets.id, id)).limit(1);
    if (!sheet) throw DomainError.notFound('Team sheet not found');
    const hidden = await this.hiddenFromTeam(sheet.team_id);
    const { before, updated } = await this.updateSheetContent(id, (content) => patch(content, hidden));
    await this.audit({ action, entityType: 'team_sheet', entityId: String(id), before, after: updated });
    const visible = updated && { ...updated, content: visibleSheetContent(updated.content, hidden) };
    await this.emitSheetEvent(id, before.team_id, 'team-sheet.updated', visible, updated?.version ?? before.version + 1);
    return visible;
  }

  /** Independent sheets have members instead of a roster, and osu! ids for their maps. */
  private async addIndependentMatches(
    team_id: number,
    playerByOsu: Map<string, { player_id: number; user_id: number }>,
    beatmapByOsu: Map<string, number>,
  ) {
    const [workspace] = await this.db.dbRead.select({ settings: teamWorkspaces.settings }).from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    const settings = asObject(workspace?.settings);
    for (const osuId of Object.values(asObject(settings.roundBeatmaps)).flatMap(asArray)) {
      if (typeof osuId === 'number') beatmapByOsu.set(String(osuId), osuId);
    }
    const memberIds = asArray(settings.members ?? settings.member_user_ids).map(Number)
      .filter((value) => Number.isInteger(value) && value > 0);
    if (!memberIds.length) return;
    const members = await this.db.dbRead.select({ id: users.id, osuId: users.osuId }).from(users)
      .where(inArray(users.id, memberIds));
    for (const member of members) {
      if (member.osuId && !playerByOsu.has(member.osuId)) {
        playerByOsu.set(member.osuId, { player_id: member.id, user_id: member.id });
      }
    }
  }

  private emitSheetEvent(id: number, team_id: number, type: string, payload: unknown, version: number) {
    return emitDomainEvent(this.db.dbWrite, {
      aggregateType: 'team-sheet', aggregateId: String(id), type, version,
      payload, metadata: { room: `team-sheet:${id}`, team_id },
    });
  }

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
    const [team] = await this.db.dbWrite.insert(teams).values({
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
    const sheet = await this.ensureTeamSheet(team.id, 'default');
    await this.audit({
      action: 'team_workspace.create_standalone',
      entityType: 'team_workspace',
      entityId: String(workspace.id),
      after: { workspace, team, sheet },
    });
    if (input.invite_user_id && input.invite_user_id !== ownerUserId) {
      await this.createInvite(workspace.id, {
        user_id: input.invite_user_id,
        invited_by: ownerUserId,
      });
    }
    return this.enrichWorkspace(workspace);
  }

  async listMyWorkspaces(userId: number) {
    const rows = await this.db.dbRead.select({
      workspace: teamWorkspaces,
      team: teams,
    })
      .from(teamWorkspaces)
      .innerJoin(teams, eq(teamWorkspaces.team_id, teams.id))
      .orderBy(asc(teamWorkspaces.updatedAt));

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
      enriched.push(await this.enrichWorkspace(row.workspace, row.team));
    }
    return enriched;
  }

  /**
   * Ensure a linked workspace for the caller's team in an edition, sync mappool
   * sheets, and return the workspace + default practice sheet id.
   */
  async ensureEditionTeamWorkspace(editionId: number, userId: number) {
    const [player] = await this.db.dbRead.select().from(players)
      .where(and(eq(players.edition_id, editionId), eq(players.user_id, userId)))
      .limit(1);
    if (!player?.team_id) throw DomainError.invalid('You are not on a team in this edition');
    const team = await this.team(player.team_id);
    if (team.edition_id !== editionId) throw DomainError.invalid('Team is not part of this edition');

    const workspace = await this.ensureWorkspace(team.id, `edition-${editionId}-team-${team.id}`);
    await this.patchWorkspace(workspace.id, (settings) => ({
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

    await this.syncTeamSheetsForTeam(team.id);
    const sheet = await this.ensureTeamSheet(team.id, 'default');
    const fresh = await this.workspace(workspace.id);
    return {
      workspace: await this.enrichWorkspace(fresh, team),
      sheet: { ...sheet, content: visibleSheetContent(sheet.content, await this.hiddenFrom(editionId)) },
      team,
      player,
    };
  }

  async normalizeWorkspaceIfNeeded(id: number) {
    const workspace = await this.workspace(id);
    if (!needsWorkspaceRoundsNormalization(workspace.settings)) {
      return { workspace, sheet: null as Awaited<ReturnType<ProductService['ensureTeamSheet']>> | null, changed: false };
    }
    const normalized = normalizeWorkspaceRounds(workspace.settings);
    // The sheet first: once the settings are saved the workspace no longer looks legacy, and a
    // failure in between would leave its scores and votes out of the sheet for good.
    const sheet = await this.ensureTeamSheet(workspace.team_id, 'default');
    const { updated: savedSheet } = await this.updateSheetContent(sheet.id, (content) => ({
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

  async getWorkspace(id: number) {
    await this.normalizeWorkspaceIfNeeded(id);
    const workspace = await this.workspace(id);
    return this.viewWorkspace(workspace);
  }

  async getWorkspaceByTeam(team_id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, team_id)).limit(1);
    if (!workspace) return null;
    await this.normalizeWorkspaceIfNeeded(workspace.id);
    return this.viewWorkspace(await this.workspace(workspace.id));
  }

  /** Everything the sheet page shows next to the saved settings. */
  private async viewWorkspace(workspace: typeof teamWorkspaces.$inferSelect) {
    const [enriched, members, round_maps] = await Promise.all([
      this.enrichWorkspace(workspace),
      this.teamMembers(workspace.team_id),
      this.roundMaps(workspace),
    ]);
    return { ...enriched, members, round_maps };
  }

  /** osu! data of the edition maps in the team's rounds, by map id. */
  private async roundMaps(workspace: { team_id: number; settings: unknown }) {
    const maps = await this.editionRoundBeatmaps(workspace.team_id, workspace.settings);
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

  private async enrichWorkspace(
    workspace: typeof teamWorkspaces.$inferSelect,
    teamRow?: typeof teams.$inferSelect | null,
  ) {
    const team = teamRow ?? await this.team(workspace.team_id);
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
    const hidden = await this.hiddenFrom(team.edition_id);
    const sheets = await this.listTeamSheets(team.id, hidden);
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

  async bulkAddRoundBeatmaps(id: number, round_id: number, beatmap_ids: number[]) {
    await this.assertPublishedBeatmaps(id, beatmap_ids);
    return this.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return {
        ...settings,
        roundBeatmaps: { ...links, [round_id]: [...new Set([...current, ...beatmap_ids])] },
      };
    }, 'team_workspace.bulk_add_round_beatmaps');
  }

  /** A linked team can only add maps its edition already published. */
  private async assertPublishedBeatmaps(workspace_id: number, beatmap_ids: number[]) {
    const team = await this.team((await this.workspace(workspace_id)).team_id);
    const valid = team.edition_id == null ? [] : await this.db.dbRead.select({ id: beatmaps.id }).from(beatmaps)
      .where(and(
        inArray(beatmaps.id, beatmap_ids),
        inArray(beatmaps.mappool_id, this.publishedMappools(team.edition_id)),
      ));
    const validIds = new Set(valid.map((map) => map.id));
    if (beatmap_ids.some((beatmapId) => !validIds.has(beatmapId))) throw DomainError.notFound('Beatmap not found');
  }

  patchWorkspacePrep(id: number, prep: JsonObject) {
    return this.patchWorkspace(id, (settings) => ({
      ...settings,
      prep: { ...asObject(settings.prep), ...prep },
    }), 'team_workspace.patch_prep');
  }

  deleteRound(id: number, round_id: number) {
    return this.patchWorkspace(id, (settings) => {
      const rounds = Array.isArray(settings.rounds)
        ? settings.rounds.filter((entry) => asObject(entry).round_id !== round_id)
        : [];
      const links = asObject(settings.roundBeatmaps);
      const { [round_id]: _removed, ...roundBeatmaps } = links;
      const prep = asObject(settings.prep);
      const { [round_id]: _prepRemoved, ...nextPrep } = prep;
      return { ...settings, rounds, roundBeatmaps, prep: nextPrep };
    }, 'team_workspace.delete_round');
  }

  removeBeatmapFromRound(id: number, round_id: number, beatmap_id: number) {
    return this.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return {
        ...settings,
        roundBeatmaps: {
          ...links,
          [round_id]: current.filter((value) => value !== beatmap_id),
        },
      };
    }, 'team_workspace.remove_beatmap');
  }

  updateRoundBeatmap(
    id: number,
    round_id: number,
    beatmap_id: number,
    input: UpdateWorkspaceRoundBeatmapDto,
  ) {
    return this.patchWorkspace(id, (settings) => {
      const details = asObject(settings.roundBeatmapDetails);
      const roundDetails = asObject(details[round_id]);
      return {
        ...settings,
        roundBeatmapDetails: {
          ...details,
          [round_id]: {
            ...roundDetails,
            [beatmap_id]: {
              ...asObject(roundDetails[beatmap_id]),
              ...(input.notes === undefined ? {} : { notes: input.notes }),
              ...(input.prep ? { prep: input.prep } : {}),
              ...(input.title === undefined ? {} : { title: input.title }),
              ...(input.slot === undefined ? {} : { slot: input.slot }),
              ...(input.cover === undefined ? {} : { cover: input.cover }),
              ...(input.artist === undefined ? {} : { artist: input.artist }),
              ...(input.difficulty === undefined ? {} : { difficulty: input.difficulty }),
              ...(input.rankingMetric === undefined
                ? {}
                : { rankingMetric: input.rankingMetric }),
              ...(input.enableFreeMod === undefined
                ? {}
                : { enableFreeMod: input.enableFreeMod }),
            },
          },
        },
      };
    }, 'team_workspace.update_round_beatmap');
  }

  async createWorkspaceJoinLink(id: number) {
    const token = randomBytes(24).toString('base64url');
    const workspace = await this.patchWorkspace(id, (settings) => ({
      ...settings,
      joinLink: { token, createdAt: new Date().toISOString() },
    }), 'team_workspace.create_join_link');
    return { workspace, token };
  }

  async getWorkspaceJoinLink(id: number) {
    const workspace = await this.visibleWorkspace(await this.workspace(id));
    const joinLink = asObject(asObject(workspace.settings).joinLink);
    if (typeof joinLink.token !== 'string') return null;
    return { workspace, token: joinLink.token };
  }

  revokeWorkspaceJoinLink(id: number) {
    return this.patchWorkspace(id, (settings) => {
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

    const team = await this.team(workspace.team_id);
    if (team.edition_id != null) await this.joinEditionTeamAs(user_id, team.edition_id, workspace.team_id);

    const members = Array.isArray(asObject(workspace.settings).members)
      ? asObject(workspace.settings).members as unknown[]
      : asArray(asObject(workspace.settings).member_user_ids);
    const updated = await this.patchWorkspace(workspace.id, (settings) => ({
      ...settings,
      members: [...new Set([...members.map(Number).filter((n) => Number.isFinite(n)), user_id])],
      member_user_ids: [...new Set([
        ...asArray(settings.member_user_ids).map(Number).filter((n) => Number.isFinite(n)),
        user_id,
      ])],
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
      await tx.update(players).set({ team_id, updatedAt: new Date() }).where(eq(players.id, player.id));
    });
  }

  async getWorkspaceSheet(id: number) {
    const workspace = await this.workspace(id);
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
    return this.patchWorkspace(id, (settings) => {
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

  listInvites(workspaceId: number) {
    return this.workspace(workspaceId).then((workspace) =>
      this.db.dbRead.select({ ...getTableColumns(teamInvites), username: users.username }).from(teamInvites)
        .innerJoin(users, eq(users.id, teamInvites.user_id))
        .where(eq(teamInvites.team_id, workspace.team_id)));
  }

  async declineInvite(workspaceId: number, user_id: number) {
    const workspace = await this.workspace(workspaceId);
    const [invite] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, workspace.team_id), eq(teamInvites.user_id, user_id))).limit(1);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    const [updated] = await this.db.dbWrite.update(teamInvites)
      .set({ status: 'declined', respondedAt: new Date(), updatedAt: new Date() })
      .where(eq(teamInvites.id, invite.id)).returning();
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
    const [updated] = await this.db.dbWrite.update(teams).set({ captain_id: user_id, updatedAt: new Date() })
      .where(eq(teams.id, team_id)).returning();
    await this.audit({ action: 'team.transfer_captain', entityType: 'team', entityId: String(team_id), after: updated });
    return updated;
  }

  async updateTeamIcon(team_id: number, iconUrl: string | null) {
    const [updated] = await this.db.dbWrite.update(teams).set({ logoUrl: iconUrl, updatedAt: new Date() })
      .where(eq(teams.id, team_id)).returning();
    if (!updated) throw DomainError.notFound('Team not found');
    await this.audit({ action: 'team.update_icon', entityType: 'team', entityId: String(team_id), after: updated });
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
    const workspace = await this.workspace(workspaceId);
    const user_id = await this.resolveUserId(input);
    const team = await this.team(workspace.team_id);
    const members = asArray(asObject(workspace.settings).members).map(Number);
    if (user_id === input.invited_by || members.includes(user_id)) {
      throw DomainError.conflict('This user is already on the team', 'DUPLICATE');
    }
    // One row per user and team: an answered or expired invite is sent again.
    const values = { invited_by: input.invited_by, expiresAt: input.expiresAt ?? null };
    const [invite] = await this.db.dbWrite.insert(teamInvites)
      .values({ team_id: workspace.team_id, user_id, ...values })
      .onConflictDoUpdate({
        target: [teamInvites.team_id, teamInvites.user_id],
        set: { ...values, status: 'pending', respondedAt: null, updatedAt: new Date() },
      }).returning();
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
    const inviteUrl = `${(process.env.FRONTEND_URL ?? '').replace(/\/$/, '')}${prefix}/sheets/workspace-invites/${workspaceId}`;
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
    const workspace = await this.workspace(workspaceId);
    const [invite] = await this.db.dbRead.select().from(teamInvites)
      .where(and(eq(teamInvites.team_id, workspace.team_id), eq(teamInvites.user_id, user_id))).limit(1);
    if (!invite || invite.status !== 'pending') throw DomainError.notFound('Pending invite not found');
    // A request to join is the player's own: only the captain can accept it.
    if (invite.invited_by === user_id) throw DomainError.forbidden('The captain has to accept this request');
    if (invite.expiresAt && invite.expiresAt <= new Date()) throw DomainError.invalid('Invite has expired', 'EXPIRED');
    const team = await this.team(workspace.team_id);
    if (team.edition_id != null) await this.joinEditionTeamAs(user_id, team.edition_id, workspace.team_id);
    await this.db.dbWrite.update(teamInvites)
      .set({ status: 'accepted', respondedAt: new Date(), updatedAt: new Date() }).where(eq(teamInvites.id, invite.id));
    await this.patchWorkspace(workspaceId, (settings) => ({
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
    const updated = await this.visibleWorkspace(await this.workspace(workspaceId));
    await this.audit({ action: 'team_workspace.accept_invite', entityType: 'team_workspace', entityId: String(workspaceId), after: { user_id } });
    return updated;
  }

  async listRounds(id: number) {
    const workspace = await this.visibleWorkspace(await this.workspace(id));
    const rounds = asObject(workspace.settings).rounds;
    return Array.isArray(rounds) ? rounds : [];
  }

  async upsertRound(id: number, input: UpsertWorkspaceRoundDto) {
    if (input.round_id === undefined) await this.assertIndependent(id);
    else {
      const hidden = await this.hiddenFromTeam((await this.workspace(id)).team_id);
      if (hidden.rounds.has(input.round_id)) throw DomainError.notFound('Round not found');
    }
    return this.patchWorkspace(id, (settings) => {
      const round_id = input.round_id ?? nextRoundId(settings);
      const rounds = asArray(settings.rounds);
      // An edited round keeps its place in the tabs.
      return {
        ...settings,
        rounds: rounds.some((entry) => asObject(entry).round_id === round_id)
          ? rounds.map((entry) => asObject(entry).round_id === round_id ? { ...asObject(entry), ...input, round_id } : entry)
          : [...rounds, { ...input, round_id }],
      };
    }, 'team_workspace.upsert_round');
  }

  /**
   * Without an edition there is no mappool to pick from: the osu! id is the map's id. With
   * `replaces_beatmap_id` it takes the place of that map, keeping the team's notes on it.
   */
  async addOsuBeatmapToRound(id: number, round_id: number, input: AddWorkspaceOsuBeatmapDto) {
    await this.assertIndependent(id);
    const { osu_beatmap_id, replaces_beatmap_id, ...details } = input;
    return this.patchWorkspace(id, (settings) => {
      if (!asArray(settings.rounds).some((entry) => asObject(entry).round_id === round_id)) {
        throw DomainError.notFound('Round not found');
      }
      const links = asObject(settings.roundBeatmaps);
      const allDetails = asObject(settings.roundBeatmapDetails);
      const roundDetails = { ...asObject(allDetails[round_id]) };
      const current = asArray(links[round_id]);
      let saved = asObject(roundDetails[osu_beatmap_id]);
      if (replaces_beatmap_id !== undefined) {
        if (!current.includes(replaces_beatmap_id)) throw DomainError.notFound('Beatmap not found');
        const { notes } = asObject(roundDetails[replaces_beatmap_id]);
        saved = notes === undefined ? {} : { notes };
        delete roundDetails[replaces_beatmap_id];
      }
      return {
        ...settings,
        roundBeatmaps: {
          ...links,
          [round_id]: [...new Set([
            ...current.map((value) => value === replaces_beatmap_id ? osu_beatmap_id : value), osu_beatmap_id,
          ])],
        },
        roundBeatmapDetails: {
          ...allDetails,
          [round_id]: {
            ...roundDetails,
            [osu_beatmap_id]: { ...saved, ...details },
          },
        },
      };
    }, 'team_workspace.add_osu_beatmap');
  }

  private async assertIndependent(id: number) {
    const team = await this.team((await this.workspace(id)).team_id);
    if (team.edition_id != null) throw DomainError.invalid('This Team sheet follows an edition: use its rounds and mappools');
  }

  async addBeatmapToRound(id: number, round_id: number, beatmap_id: number) {
    await this.assertPublishedBeatmaps(id, [beatmap_id]);
    return this.patchWorkspace(id, (settings) => {
      const links = asObject(settings.roundBeatmaps);
      const current = Array.isArray(links[round_id]) ? links[round_id] as unknown[] : [];
      return { ...settings, roundBeatmaps: { ...links, [round_id]: [...new Set([...current, beatmap_id])] } };
    }, 'team_workspace.add_beatmap');
  }

  /** Guests can be taken off; the players of the edition team come and go with the roster. */
  async removeMember(id: number, user_id: number) {
    const { team_id } = await this.workspace(id);
    const [player] = await this.db.dbRead.select({ id: players.id }).from(players)
      .where(and(eq(players.team_id, team_id), eq(players.user_id, user_id))).limit(1);
    if (player) {
      throw DomainError.conflict('This person plays in the edition team: change the team roster instead', 'TEAM_MEMBER');
    }
    const without = (value: unknown) => asArray(value).filter((entry) => Number(entry) !== user_id);
    return this.patchWorkspace(id, (settings) => ({
      ...settings,
      members: without(settings.members),
      ...(settings.member_user_ids === undefined ? {} : { member_user_ids: without(settings.member_user_ids) }),
    }), 'team_workspace.remove_member');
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
    const workspace = await this.workspace(id);
    if (input.name !== undefined) {
      const team = await this.team(workspace.team_id);
      const [updatedTeam] = await this.db.dbWrite.update(teams)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(teams.id, team.id)).returning();
      await this.audit({
        action: 'team.update_name', entityType: 'team', entityId: String(team.id),
        before: { name: team.name }, after: { name: updatedTeam?.name },
      });
    }
    const updated = await this.patchWorkspace(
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
    return this.patchWorkspace(id, (settings) => ({ ...settings, iconUrl }), 'team_workspace.update_icon');
  }

  private async patchWorkspace(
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

  private async workspace(id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces).where(eq(teamWorkspaces.id, id)).limit(1);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace;
  }

  private async team(id: number) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) throw DomainError.notFound('Team not found');
    return team;
  }

  async upsertWeekly(input: UpsertWeeklyAvailabilityDto) {
    const weekly = mergeWeeklySlots(input.weekly as WeeklyAvailabilitySlot[]);
    const edition_id = input.edition_id ?? null;
    const rows = await this.getMine(input.user_id, edition_id);
    const existing = rows[0];
    if (existing) {
      const [updated] = await this.db.dbWrite.update(userAvailabilities).set({
        timezone: input.timezone ?? existing.timezone,
        recurrence: { ...asObject(existing.recurrence), weekly },
        edition_id,
        updatedAt: new Date(),
      }).where(eq(userAvailabilities.id, existing.id)).returning();
      await this.audit({
        action: 'availability.upsert_weekly',
        entityType: 'user_availability',
        entityId: String(existing.id),
        before: existing,
        after: updated,
      });
      return updated;
    }
    const startsAt = new Date('1970-01-01T00:00:00.000Z');
    const endsAt = new Date('9999-12-31T23:59:59.000Z');
    const [created] = await this.db.dbWrite.insert(userAvailabilities).values({
      edition_id,
      user_id: input.user_id,
      startsAt,
      endsAt,
      timezone: input.timezone ?? 'UTC',
      recurrence: { weekly },
    }).returning();
    if (!created) throw new Error('Availability could not be saved');
    await this.audit({
      action: 'availability.upsert_weekly',
      entityType: 'user_availability',
      entityId: String(created.id),
      after: created,
    });
    return created;
  }

  /** Global availability by default (`edition_id` null). */
  getMine(user_id: number, edition_id?: number | null) {
    if (edition_id == null) {
      return this.db.dbRead.select().from(userAvailabilities).where(and(
        eq(userAvailabilities.user_id, user_id),
        isNull(userAvailabilities.edition_id),
      )).orderBy(asc(userAvailabilities.startsAt));
    }
    return this.db.dbRead.select().from(userAvailabilities).where(and(
      eq(userAvailabilities.edition_id, edition_id),
      eq(userAvailabilities.user_id, user_id),
    )).orderBy(asc(userAvailabilities.startsAt));
  }

  async getGlobalOrLegacyMine(user_id: number) {
    const global = await this.getMine(user_id, null);
    if (global.length) return global;
    // Fallback: ETL attached legacy rows to the first edition before this fix.
    return this.db.dbRead.select().from(userAvailabilities)
      .where(eq(userAvailabilities.user_id, user_id))
      .orderBy(asc(userAvailabilities.startsAt));
  }

  /** Availability row, only if it belongs to `actorUserId`; never reveals other users' rows. */
  private async ownedAvailability(id: number, actorUserId: number) {
    const [row] = await this.db.dbRead.select().from(userAvailabilities)
      .where(eq(userAvailabilities.id, id)).limit(1);
    if (!row) throw DomainError.notFound('Availability not found');
    if (row.user_id !== actorUserId) throw DomainError.forbidden('Availability belongs to another user');
    return row;
  }

  private async updateOwnedRecurrence(
    id: number,
    actorUserId: number,
    action: string,
    change: (recurrence: JsonObject) => JsonObject,
  ) {
    const before = await this.ownedAvailability(id, actorUserId);
    const [updated] = await this.db.dbWrite.update(userAvailabilities).set({
      recurrence: change(asObject(before.recurrence)),
      updatedAt: new Date(),
    }).where(eq(userAvailabilities.id, id)).returning();
    await this.audit({
      action,
      entityType: 'user_availability',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  setDateOverrides(id: number, actorUserId: number, overrides: JsonObject) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.set_date_overrides', (recurrence) => ({
      ...recurrence,
      dateOverrides: overrides,
    }));
  }

  upsertDayOverride(id: number, actorUserId: number, input: UpsertDayOverrideDto) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.upsert_day_override', (recurrence) => ({
      ...recurrence,
      dateOverrides: { ...asObject(recurrence.dateOverrides), [input.date]: mergeSlots(input.slots as TimedSlot[]) },
    }));
  }

  deleteDayOverride(id: number, actorUserId: number, date: string) {
    return this.updateOwnedRecurrence(id, actorUserId, 'availability.delete_day_override', (recurrence) => {
      const { [date]: _removed, ...dateOverrides } = asObject(recurrence.dateOverrides);
      return { ...recurrence, dateOverrides };
    });
  }

  async myCalendar(input: {
    user_id: number;
    from: string;
    to: string;
    viewTimezone?: string;
    edition_id?: number | null;
  }) {
    const rows = input.edition_id != null
      ? await this.getMine(input.user_id, input.edition_id)
      : await this.getGlobalOrLegacyMine(input.user_id);
    const primary = rows[0];
    const recurrence = asObject(primary?.recurrence);
    const timezone = primary?.timezone ?? 'UTC';
    const viewTimezone = resolveIntlTimeZone(input.viewTimezone ?? timezone);
    const cells = buildUserCalendarCells({
      from: input.from,
      to: input.to,
      viewTimezone,
      userTimezone: resolveIntlTimeZone(timezone),
      weekly: weeklyFromRecurrence(recurrence),
      overridesByDate: dateOverridesMap(recurrence.dateOverrides),
    });
    return {
      timezone,
      viewTimezone,
      from: input.from,
      to: input.to,
      cells,
    };
  }

  async teamCalendar(input: {
    team_id: number;
    from: string;
    to: string;
    viewTimezone?: string;
    teamSize?: number;
  }) {
    const team = await this.team(input.team_id);
    const playersOnTeam = await this.db.dbRead.select().from(players)
      .where(eq(players.team_id, input.team_id));
    const workspace = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.team_id, input.team_id)).limit(1).then((rows) => rows[0] ?? null);
    const settings = asObject(workspace?.settings);
    const memberUserIds = new Set<number>();
    for (const player of playersOnTeam) {
      if (player.user_id) memberUserIds.add(player.user_id);
    }
    for (const value of asArray(settings.members ?? settings.member_user_ids)) {
      const id = Number(value);
      if (Number.isFinite(id)) memberUserIds.add(id);
    }
    if (team.captain_id) memberUserIds.add(team.captain_id);

    const viewTimezone = resolveIntlTimeZone(input.viewTimezone ?? 'UTC');
    const teamSize = input.teamSize
      ?? (typeof settings.team_size === 'number' ? settings.team_size : 1);
    const memberCells = [];
    for (const userId of memberUserIds) {
      const rows = await this.getGlobalOrLegacyMine(userId);
      const primary = rows[0];
      const recurrence = asObject(primary?.recurrence);
      const cells = buildUserCalendarCells({
        from: input.from,
        to: input.to,
        viewTimezone,
        userTimezone: resolveIntlTimeZone(primary?.timezone ?? 'UTC'),
        weekly: weeklyFromRecurrence(recurrence),
        overridesByDate: dateOverridesMap(recurrence.dateOverrides),
      });
      const player = playersOnTeam.find((row) => row.user_id === userId);
      memberCells.push({
        user_id: userId,
        player_id: player?.id,
        name: String(userId),
        cells,
      });
    }
    const cells = aggregateTeamCalendarCells({ memberCells, teamSize });
    return {
      team_id: input.team_id,
      edition_id: team.edition_id,
      teamSize,
      rosterCount: memberCells.length,
      viewTimezone,
      from: input.from,
      to: input.to,
      mode: memberCells.length > teamSize ? 'option1' : 'option2',
      cells,
    };
  }

  /** Always on behalf of a team: the one named (the caller checks who may), else the player's. */
  async createScheduleRequest(input: CreateScheduleRequestDto) {
    const { kind, ...values } = input;
    const team_id = values.team_id != null
      ? await this.editionTeamId(values.edition_id, values.team_id)
      : await resolveEditionTeamForUser(this.db.dbRead, values.edition_id, values.requested_by);
    const payload = asObject(values.payload);
    const scheduledAt = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    if (kind === 'qualifier_propose_lobby') {
      if (!scheduledAt) throw DomainError.invalid('schedule_at is required');
      payload.round_id = await this.proposalRoundId(values.edition_id, payload.round_id);
    }
    if (kind === 'bracket_propose_time') {
      if (!scheduledAt) throw DomainError.invalid('schedule_at is required');
      const nodeId = payload.bracket_node_id == null ? null : requiredId(payload, 'bracket_node_id');
      payload.bracket_node_id = (await resolveProposalNode(this.db.dbRead, values.edition_id, team_id, nodeId)).id;
    }
    const [created] = await this.db.dbWrite.insert(scheduleRequests).values({
      ...values,
      team_id,
      payload,
      requestedAt: values.requestedAt ?? new Date(),
      type: kind,
      // Match-time proposals wait for the opposing captain before staff.
      status: 'pending',
    }).returning();
    if (!created) throw new Error('Schedule request could not be created');
    await this.audit({ action: 'schedule_request.create', entityType: 'schedule_request', entityId: String(created.id), after: created });
    return created;
  }

  private async editionTeamId(edition_id: number, team_id: number): Promise<number> {
    const team = await this.team(team_id);
    if (team.edition_id !== edition_id) throw DomainError.invalid('Team is not part of this edition');
    return team.id;
  }

  /** The named qualifier round, or the only one the edition has. */
  private async proposalRoundId(edition_id: number, named: unknown): Promise<number> {
    const rows = await this.db.dbRead.select({ id: rounds.id, name: rounds.name, settings: rounds.settings })
      .from(rounds)
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .where(or(eq(divisions.edition_id, edition_id), eq(phases.edition_id, edition_id)));
    const qualifiers = rows.filter(isQualifierRound);
    if (named == null && qualifiers.length !== 1) throw DomainError.invalid('round_id is required');
    const round = named == null ? qualifiers[0] : qualifiers.find((row) => row.id === Number(named));
    if (!round) throw DomainError.notFound('Qualifier round not found in this edition');
    return round.id;
  }

  /** Free self-serve join to an open qualifier lobby (no staff approval). */
  async joinQualifierLobbyDirect(input: {
    edition_id: number;
    lobby_id: number;
    user_id: number;
    team_id?: number | null;
  }) {
    const team_id = await resolveEditionTeamForUser(
      this.db.dbRead,
      input.edition_id,
      input.user_id,
      input.team_id,
    );
    const lobby = await joinQualifierLobbyMembership(this.db, {
      edition_id: input.edition_id,
      lobby_id: input.lobby_id,
      team_id,
    });
    await this.audit({
      action: 'qualifier_lobby.join',
      entityType: 'lobby',
      entityId: String(lobby.id),
      after: { edition_id: input.edition_id, team_id, lobby_id: lobby.id },
    });
    return lobby;
  }

  /** Free self-serve move between qualifier lobbies (no staff approval). */
  async switchQualifierLobbyDirect(input: {
    edition_id: number;
    lobby_id: number;
    user_id: number;
    team_id?: number | null;
    from_lobby_id?: number | null;
  }) {
    const team_id = await resolveEditionTeamForUser(
      this.db.dbRead,
      input.edition_id,
      input.user_id,
      input.team_id,
    );
    const lobby = await switchQualifierLobbyMembership(this.db, {
      edition_id: input.edition_id,
      lobby_id: input.lobby_id,
      team_id,
      from_lobby_id: input.from_lobby_id,
    });
    await this.audit({
      action: 'qualifier_lobby.switch',
      entityType: 'lobby',
      entityId: String(lobby.id),
      after: {
        edition_id: input.edition_id,
        team_id,
        lobby_id: lobby.id,
        from_lobby_id: input.from_lobby_id ?? null,
      },
    });
    return lobby;
  }

  listScheduleRequests(edition_id: number) {
    return this.db.dbRead.select().from(scheduleRequests)
      .where(eq(scheduleRequests.edition_id, edition_id)).orderBy(asc(scheduleRequests.createdAt));
  }

  /**
   * Requests a player may see: their own (or their teams') plus match-time proposals of the
   * edition, which opposing captains must be able to find to accept. Non-participants see none.
   */
  async listScheduleRequestsForUser(edition_id: number, user_id: number) {
    const [player] = await this.db.dbRead.select({ team_id: players.team_id }).from(players)
      .where(and(eq(players.edition_id, edition_id), eq(players.user_id, user_id))).limit(1);
    if (!player) return [];
    const rows = await this.listScheduleRequests(edition_id);
    return rows.filter((row) =>
      Number(row.requested_by) === user_id
      || (player.team_id != null && Number(row.team_id) === Number(player.team_id))
      || row.type === 'bracket_propose_time');
  }

  /**
   * Opposing captain accepts a pending match-time proposal.
   * Qualifier kinds do not require peer accept — staff can approve from `pending`.
   */
  async peerAcceptScheduleRequest(id: number, acceptedBy: number, note?: string) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.status !== 'pending') throw DomainError.invalid('Schedule request is not awaiting peer acceptance');
    if (before.type !== 'bracket_propose_time') {
      throw DomainError.invalid('Only match-time proposals require captain agreement');
    }
    if (Number(before.requested_by) === Number(acceptedBy)) {
      throw DomainError.invalid('Requester cannot peer-accept their own proposal');
    }
    const captained = await this.db.dbRead.select({ id: teams.id }).from(teams)
      .where(and(eq(teams.edition_id, before.edition_id), eq(teams.captain_id, acceptedBy)));
    const { teamIds } = await proposalNode(
      this.db.dbRead, before.edition_id, requiredId(asObject(before.payload), 'bracket_node_id'),
    );
    if (!captained.some((team) => team.id !== before.team_id && teamIds.includes(team.id))) {
      throw DomainError.forbidden('Only the captain of the other team can accept a proposal');
    }
    const resolution = {
      ...asObject(before.resolution),
      peer_accepted_by: acceptedBy,
      ...(note ? { peer_note: note } : {}),
      peer_accepted_at: new Date().toISOString(),
    };
    const [updated] = await this.db.dbWrite.update(scheduleRequests)
      .set({ status: 'peer_accepted', resolution, updatedAt: new Date() })
      .where(eq(scheduleRequests.id, id)).returning();
    await this.audit({
      action: 'schedule_request.peer_accept',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  async approveScheduleRequest(id: number, resolution: JsonObject) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.type === 'bracket_propose_time' && before.status !== 'peer_accepted') {
      throw DomainError.invalid('Match-time proposals need captain agreement before staff approval');
    }
    if (before.status !== 'pending' && before.status !== 'peer_accepted') {
      throw DomainError.invalid('Schedule request cannot be approved in its current status');
    }
    const payload = { ...asObject(before.payload), ...resolution };
    const [updated] = await this.db.dbWrite.transaction(async (tx) => {
      // A double click or a second staff member must not apply it twice.
      const [current] = await tx.select({ status: scheduleRequests.status }).from(scheduleRequests)
        .where(eq(scheduleRequests.id, id)).for('update').limit(1);
      if (current?.status !== before.status) throw DomainError.conflict('Schedule request was just resolved');
      await applyScheduleRequest(tx, before.type, before, payload);
      return tx.update(scheduleRequests).set({
        status: 'approved', resolution: { ...asObject(before.resolution), ...resolution }, updatedAt: new Date(),
      }).where(eq(scheduleRequests.id, id)).returning();
    });
    await this.audit({
      action: 'schedule_request.approve',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }

  async rejectScheduleRequest(id: number, resolution: JsonObject) {
    const [before] = await this.db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Schedule request not found');
    if (before.status === 'approved' || before.status === 'rejected') {
      throw DomainError.invalid('Schedule request is already resolved');
    }
    const [updated] = await this.db.dbWrite.update(scheduleRequests)
      .set({
        status: 'rejected',
        resolution: { ...asObject(before.resolution), ...resolution },
        updatedAt: new Date(),
      })
      .where(eq(scheduleRequests.id, id)).returning();
    await this.audit({
      action: 'schedule_request.reject',
      entityType: 'schedule_request',
      entityId: String(id),
      before,
      after: updated,
    });
    return updated;
  }
}

type Transaction = Parameters<Parameters<DbPair['dbWrite']['transaction']>[0]>[0];

async function applyScheduleRequest(
  tx: Transaction,
  kind: string,
  request: typeof scheduleRequests.$inferSelect,
  payload: JsonObject,
) {
  if (kind === 'qualifier_propose_lobby') {
    const round_id = requiredId(payload, 'round_id');
    const scheduledAt = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    const [created] = await tx.insert(lobbies).values({
      edition_id: request.edition_id,
      round_id,
      name: typeof payload.name === 'string' ? payload.name : 'Qualifier lobby',
      scheduledAt,
      settings: request.team_id ? { team_ids: [request.team_id] } : {},
    }).returning();
    if (!created) throw new Error('Qualifier lobby could not be created');
    return;
  }

  if (kind === 'qualifier_join') {
    if (!request.team_id) throw DomainError.invalid('Schedule request has no team');
    await updateLobbyTeams(tx, requiredId(payload, 'lobby_id'), request.team_id, 'add', request.edition_id);
    return;
  }

  if (kind === 'qualifier_switch_lobby') {
    if (!request.team_id) throw DomainError.invalid('Schedule request has no team');
    await updateLobbyTeams(tx, requiredId(payload, 'from_lobby_id'), request.team_id, 'remove', request.edition_id);
    await updateLobbyTeams(tx, requiredId(payload, 'lobby_id'), request.team_id, 'add', request.edition_id);
    return;
  }

  if (kind === 'bracket_propose_time') {
    const schedule_at = optionalDate(payload.schedule_at ?? payload.proposedScheduleAt);
    if (!schedule_at) throw DomainError.invalid('schedule_at is required');
    await scheduleNode(tx, request.edition_id, requiredId(payload, 'bracket_node_id'), schedule_at);
    return;
  }

  throw DomainError.invalid(`Unsupported schedule request kind: ${kind}`);
}

function isPlainObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Settings that say who is in the sheet and who leads it. */
const PEOPLE_SETTINGS = new Set(['members', 'member_user_ids', 'owner_user_id', 'captain_user_id']);

function withoutPeople(settings: JsonObject): JsonObject {
  return Object.fromEntries(Object.entries(settings).filter(([key]) => !PEOPLE_SETTINGS.has(key)));
}

function mergeSettings(base: JsonObject, incoming: JsonObject): JsonObject {
  const next: JsonObject = { ...base };
  for (const [key, value] of Object.entries(incoming)) {
    next[key] = isPlainObject(value) && isPlainObject(next[key])
      ? mergeSettings(next[key] as JsonObject, value)
      : value;
  }
  return next;
}

function requiredId(value: JsonObject, key: string): number {
  const field = value[key];
  if (typeof field === 'number' && field > 0) return field;
  if (typeof field === 'string' && /^\d+$/.test(field)) return Number(field);
  throw DomainError.invalid(`${key} is required`);
}

function optionalDate(value: unknown): Date | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && !(value instanceof Date)) throw DomainError.invalid('Invalid schedule_at');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw DomainError.invalid('Invalid schedule_at');
  return date;
}
export * from './team-access.js';
