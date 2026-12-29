import { updateEditionRow } from '@osutourney/edition';
import { updateMappool } from '@osutourney/mappool';
import { updateWorkspace } from '@osutourney/product';
import { updateTeam } from '@osutourney/roster';
import { updateTournamentRow } from '@osutourney/tournament';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { emitDomainEvent, type AuditRecorder } from '@osutourney/audit';
import { pickThemeColors } from '@osutourney/contracts/branding';
import { asRecord } from '@osutourney/contracts/json';
import { sanitizeSiteTheme } from '@osutourney/contracts/site-theme';
import { editions, mappools, players, teamWorkspaces, teams, tournaments, type DbPair } from '@osutourney/database';
import { and, eq, sql, type SQLWrapper } from 'drizzle-orm';
import { withoutEditionSecrets } from '@osutourney/contracts/edition-settings';
import { optimizeImageAsset, type AssetKind } from './optimize.js';
import {
  createBlobStore, type BlobStore, type StorageConfig,
} from './storage.js';
import { releaseImages } from './infrastructure/orphans.js';
import { DomainError } from '@osutourney/domain-kit';

export {
  BlobgateStore, createBlobStore, loadStorageConfig, LocalDiskStorage,
  type BlobStore, type StorageConfig,
} from './storage.js';
export { optimizeImageAsset, type AssetKind } from './optimize.js';
export { IMAGE_REFERENCES, isImageReferenced, ownedImageKey, releaseImages } from './infrastructure/orphans.js';

type JsonObject = Record<string, unknown>;

export class MediaService {
  private readonly storage: BlobStore;

  constructor(
    private readonly db: DbPair,
    storage: BlobStore | StorageConfig,
    private readonly audit?: AuditRecorder,
  ) {
    this.storage = 'put' in storage
        ? storage
      : createBlobStore(storage);
  }

  /** Deletes the replaced images nothing mentions any more. Call it once the change is saved. */
  release(urls: readonly unknown[]): Promise<void> {
    return releaseImages(this.db.dbWrite, this.storage, urls);
  }

  /** Custom mappool cover image; URL is stored under `mappools.rules.coverUrl`. */
  async saveMappoolCover(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(mappools, id, 'Mappool');
    const url = await this.saveAsset('mappool', 'cover', file);
    const [before] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Mappool not found');
    const rules: Record<string, unknown> = {
      ...asObject(before.rules),
      coverUrl: url,
      coverSource: 'custom',
    };
    delete rules.coverBeatmapId;
    const [updated] = await updateMappool(this.db.dbWrite, id, {
      rules,
    }).returning();
    await this.audit?.({
      action: 'mappool.upload_cover', entityType: 'mappool', entityId: String(id), before, after: updated,
    });
    await this.release([asObject(before.rules).coverUrl]);
    return { url, mappool: updated };
  }

  /** Upload an image into the portal media library (for block image/hero URLs). */
  async saveEditionPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(editions, id, 'Edition');
    const url = await this.saveAsset('edition', 'cover', file);
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, id)).limit(1);
    if (!edition) throw DomainError.notFound('Edition not found');
    const portal = asObject(edition.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const [updated] = await updateEditionRow(this.db.dbWrite, id, {
      portal: { ...portal, mediaLibrary: nextLibrary },
    }).returning();
    await this.release(droppedFrom(portal.mediaLibrary, nextLibrary));
    return { url, portal: updated?.portal ?? { ...portal, mediaLibrary: nextLibrary }, edition: withoutEditionSecrets(updated) };
  }

  /** Upload an image into the tournament hub portal media library. */
  async saveTournamentPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(tournaments, id, 'Tournament');
    const url = await this.saveAsset('tournament', 'cover', file);
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    const portal = asObject(settings.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const nextPortal = { ...portal, mediaLibrary: nextLibrary };
    const [updated] = await updateTournamentRow(this.db.dbWrite, id, {
      settings: { ...settings, portal: nextPortal },
    }).returning();
    await this.release(droppedFrom(portal.mediaLibrary, nextLibrary));
    return { url, portal: nextPortal, tournament: updated };
  }

  async saveTournamentAsset(id: number, kind: AssetKind, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(tournaments, id, 'Tournament');
    const url = await this.saveAsset('tournament', kind, file);
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const [updated] = await updateTournamentRow(this.db.dbWrite, id, {
      ...(kind === 'icon' ? { logoUrl: url } : {}),
      settings: patchJson(tournaments.settings, { [kind]: url }),
    }).returning();
    await this.release(tournamentAssetUrls(tournament, kind));
    return updated;
  }

  /** Stores an appeal evidence file as-is (no re-encoding) under an unguessable key. */
  async saveAppealAttachment(
    screeningId: number,
    file: { name: string; contentType: string; buffer: Buffer },
  ) {
    const key = `appeals/${screeningId}/${randomUUID()}${extname(file.name).toLowerCase()}`;
    await this.storage.put(key, file.buffer, file.contentType);
    return {
      name: file.name,
      url: this.storage.publicUrl(key),
      contentType: file.contentType,
      size: file.buffer.length,
    };
  }

  /** Upload a team icon and keep a small picker library in team settings. */
  async saveTeamIcon(id: number, file: { buffer: Buffer; originalname: string }, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const url = await this.saveAsset('team', 'icon', file);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const [updated] = await updateTeam(this.db.dbWrite, id, {
      logoUrl: url,
      settings: { ...asObject(before.settings), iconLibrary: nextIconLibrary(asObject(before.settings).iconLibrary, url) },
    }).returning();
    await this.release([before.logoUrl, ...droppedFrom(
      asObject(before.settings).iconLibrary, nextIconLibrary(asObject(before.settings).iconLibrary, url),
    )]);
    await this.audit?.({ actor_id: actorId, action: 'team.upload_icon', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamIcon(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const [updated] = await updateTeam(this.db.dbWrite, id, { logoUrl: null  }).returning();
    await this.release([before.logoUrl]);
    await this.audit?.({ actor_id: actorId, action: 'team.clear_icon', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return updated;
  }

  /** Upload a team banner/cover into `teams.settings.banner`. */
  async saveTeamBanner(id: number, file: { buffer: Buffer; originalname: string }, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const url = await this.saveAsset('team', 'banner', file);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const [updated] = await updateTeam(this.db.dbWrite, id, {
      settings: patchJson(teams.settings, { banner: url }),
    }).returning();
    await this.release([asObject(before.settings).banner]);
    await this.audit?.({ actor_id: actorId, action: 'team.upload_banner', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamBanner(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const [updated] = await updateTeam(this.db.dbWrite, id, {
      settings: patchJson(teams.settings, {}, 'banner'),
    }).returning();
    await this.release([asObject(before.settings).banner]);
    await this.audit?.({ actor_id: actorId, action: 'team.clear_banner', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return updated;
  }

  /** Upload a workspace icon; stored in workspace settings so PATCH stays canonical. */
  async saveWorkspaceIcon(id: number, file: { buffer: Buffer; originalname: string }, actorId?: string | number) {
    const workspace = await this.workspaceWithTeam(id);
    await this.assertTeamEditor(workspace.team_id, actorId);
    const url = await this.saveAsset('team-workspace', 'icon', file);
    const [updated] = await updateWorkspace(this.db.dbWrite, id, {
      settings: {
        ...asObject(workspace.settings),
        iconUrl: url,
        iconLibrary: nextIconLibrary(asObject(workspace.settings).iconLibrary, url),
      },
    }).returning();
    await this.release([asObject(workspace.settings).iconUrl, ...droppedFrom(
      asObject(workspace.settings).iconLibrary, nextIconLibrary(asObject(workspace.settings).iconLibrary, url),
    )]);
    await this.audit?.({ actor_id: actorId, action: 'team_workspace.upload_icon', entityType: 'team_workspace', entityId: String(id), before: workspace, after: updated });
    await this.emitUpdated('team-workspace', id, 'team-workspace.updated', updated, `team-workspace:${id}`);
    return { url, workspace: updated };
  }

  async clearWorkspaceIcon(id: number, actorId?: string | number) {
    const workspace = await this.workspaceWithTeam(id);
    await this.assertTeamEditor(workspace.team_id, actorId);
    const { iconUrl, ...settings } = asObject(workspace.settings);
    const [updated] = await updateWorkspace(this.db.dbWrite, id, { settings  }).returning();
    await this.release([iconUrl]);
    await this.audit?.({ actor_id: actorId, action: 'team_workspace.clear_icon', entityType: 'team_workspace', entityId: String(id), before: workspace, after: updated });
    await this.emitUpdated('team-workspace', id, 'team-workspace.updated', updated, `team-workspace:${id}`);
    return updated;
  }

  async clearTournamentAsset(id: number, kind: AssetKind) {
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const [updated] = await updateTournamentRow(this.db.dbWrite, id, {
      ...(kind === 'icon' ? { logoUrl: null } : {}),
      settings: patchJson(tournaments.settings, {}, kind),
    }).returning();
    await this.release(tournamentAssetUrls(tournament, kind));
    return updated;
  }

  async applyThemeToTournament(id: number, theme: JsonObject) {
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    // `theme.colors` is the full ThemeColors palette: it replaces settings.colors so keys can be cleared.
    const hasColors = 'colors' in theme;
    const colors = pickThemeColors(theme.colors);
    const { colors: _colors, ...themeRest } = theme;
    const cleanTheme = sanitizeSiteTheme(themeRest);
    const existingTheme = asObject(settings.theme);
    const [updated] = await updateTournamentRow(this.db.dbWrite, id, {
      settings: {
        ...settings,
        theme: { ...existingTheme, ...cleanTheme },
        ...(hasColors ? { colors } : {}),
      },
    }).returning();
    return updated;
  }

  private async assertExists(
    table: typeof editions | typeof tournaments | typeof mappools, id: number, label: string,
  ) {
    const [row] = await this.db.dbRead.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
    if (!row) throw DomainError.notFound(`${label} not found`);
  }

  private async workspaceWithTeam(id: number) {
    const [workspace] = await this.db.dbRead.select().from(teamWorkspaces)
      .where(eq(teamWorkspaces.id, id)).limit(1);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace;
  }

  private async assertTeamEditor(teamId: number, actorId?: string | number) {
    if (actorId == null) return;
    const userId = typeof actorId === 'number' ? actorId : Number(actorId);
    if (!Number.isFinite(userId)) throw DomainError.forbidden('Forbidden: invalid user');
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (team?.captain_id === userId) return;
    const [player] = await this.db.dbRead.select({ id: players.id }).from(players)
      .where(and(eq(players.team_id, teamId), eq(players.user_id, userId))).limit(1);
    if (!player) throw DomainError.forbidden('Forbidden: not a team member');
  }

  private async emitUpdated(
    aggregateType: string,
    id: number,
    type: string,
    payload: unknown,
    room: string,
  ) {
    if (!this.audit) return;
    await emitDomainEvent(this.db.dbWrite, {
      aggregateType, aggregateId: String(id), type, payload,
      metadata: { room },
    });
  }

  private async saveAsset(entity: string, kind: AssetKind, file: { buffer: Buffer; originalname: string }) {
    const sourceExt = normalizeUploadExtension(file.originalname, file.buffer);
    const optimized = await optimizeImageAsset(kind, file.buffer, sourceExt);
    const relativePath = `${entity}/${kind}/${randomUUID()}${optimized.extension}`;
    await this.storage.put(relativePath, optimized.buffer, optimized.contentType);
    return this.storage.publicUrl(relativePath);
  }
}

/** Writes only the named keys, so two uploads at once do not undo each other. */
function patchJson(column: SQLWrapper, values: JsonObject, remove?: string): JsonObject {
  const kept = remove
    ? sql`(coalesce(${column}, '{}'::jsonb) - ${remove}::text)`
    : sql`coalesce(${column}, '{}'::jsonb)`;
  return sql`${kept} || ${JSON.stringify(values)}::jsonb` as unknown as JsonObject;
}

function droppedFrom(previous: unknown, next: string[]): unknown[] {
  return Array.isArray(previous) ? previous.filter((url) => !next.includes(url)) : [];
}

/** The icon lives in two places; both hold what is being replaced. */
function tournamentAssetUrls(row: { logoUrl: string | null; settings: unknown }, kind: AssetKind): unknown[] {
  return [asRecord(row.settings)[kind], ...(kind === 'icon' ? [row.logoUrl] : [])];
}

export function nextIconLibrary(value: unknown, url: string): string[] {
  const library = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
  return [url, ...library.filter((item) => item !== url)].slice(0, 48);
}

const ALLOWED_UPLOAD_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico']);

function normalizeUploadExtension(originalname: string, buffer: Buffer): string {
  const extension = extname(originalname).toLowerCase();
  if (!ALLOWED_UPLOAD_EXT.has(extension)) {
    throw DomainError.invalid(`Unsupported upload extension: ${extension || '(none)'}`);
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw DomainError.invalid('Upload exceeds 5MB limit');
  }
  if (!looksLikeImage(buffer, extension)) {
    throw DomainError.invalid('Upload content does not match an allowed image type');
  }
  return extension === '.jpeg' ? '.jpg' : extension;
}

function looksLikeImage(buffer: Buffer, extension: string): boolean {
  if (buffer.length < 12) return false;
  if (extension === '.png' && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true;
  }
  if ((extension === '.jpg' || extension === '.jpeg') && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return true;
  }
  if (extension === '.gif' && buffer.slice(0, 3).toString('ascii') === 'GIF') return true;
  if (extension === '.webp' && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return true;
  }
  if (extension === '.ico' && buffer[0] === 0x00 && buffer[1] === 0x00 && (buffer[2] === 0x01 || buffer[2] === 0x02)) {
    return true;
  }
  return false;
}

/** @deprecated Prefer `pickThemeColors` from `@osutourney/contracts`. */
export function sanitizeThemeColors(value: unknown): Record<string, string> {
  return pickThemeColors(value);
}

const asObject = asRecord;
