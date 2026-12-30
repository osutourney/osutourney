import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { AuditRecorder } from '@osutourney/audit';
import { pickThemeColors } from '@osutourney/contracts/branding';
import { asRecord } from '@osutourney/contracts/json';
import { sanitizeSiteTheme } from '@osutourney/contracts/site-theme';
import type { editions } from '@osutourney/database/edition';
import type { mappools } from '@osutourney/database/mappool';
import type { teamWorkspaces } from '@osutourney/database/product';
import type { teams } from '@osutourney/database/roster';
import type { tournaments } from '@osutourney/database/tournament';
import { withoutEditionSecrets } from '@osutourney/contracts/edition-settings';
import { optimizeImageAsset, type AssetKind } from './application/optimize.js';
import {
  createBlobStore, type BlobStore, type StorageConfig,
} from './application/storage.js';
import type { ImageColumns } from './infrastructure/orphans.js';
import type { MediaStore } from './stores.js';
import { DomainError } from '@osutourney/domain-kit';

export {
  BlobgateStore, createBlobStore, loadStorageConfig, LocalDiskStorage,
  type BlobStore, type StorageConfig,
} from './application/storage.js';
export { optimizeImageAsset, type AssetKind } from './application/optimize.js';
export { createMediaStore } from './infrastructure/store.js';
export type { MediaStore } from './stores.js';
export { isImageReferenced, ownedImageKey, releaseImages, type ImageColumns } from './infrastructure/orphans.js';

type JsonObject = Record<string, unknown>;

type Edition = typeof editions.$inferSelect;
type Tournament = typeof tournaments.$inferSelect;
type Mappool = typeof mappools.$inferSelect;
type Team = typeof teams.$inferSelect;
type Workspace = typeof teamWorkspaces.$inferSelect;

/** The rows media puts images on, read and written by the modules that own them. */
export type MediaSources = {
  imageColumns: ImageColumns;
  edition(id: number): Promise<Edition | undefined>;
  tournament(id: number): Promise<Tournament | undefined>;
  mappool(id: number): Promise<Mappool | undefined>;
  team(id: number): Promise<Team | undefined>;
  workspace(id: number): Promise<Workspace | undefined>;
  isTeamPlayer(teamId: number, userId: number): Promise<boolean>;
  updateEdition(id: number, values: { portal: JsonObject }): Promise<Edition | undefined>;
  updateTournament(id: number, values: { settings: JsonObject }): Promise<Tournament | undefined>;
  updateMappool(id: number, values: { rules: JsonObject }): Promise<Mappool | undefined>;
  updateTeam(id: number, values: { logoUrl?: string | null; settings?: JsonObject }): Promise<Team | undefined>;
  updateWorkspace(id: number, values: { settings: JsonObject }): Promise<Workspace | undefined>;
  /** Writes only the named keys, so two uploads at once do not undo each other. */
  patchTournamentSettings(id: number, set: JsonObject, remove?: string, logoUrl?: string | null): Promise<Tournament | undefined>;
  patchTeamSettings(id: number, set: JsonObject, remove?: string): Promise<Team | undefined>;
};

export class MediaService {
  private readonly storage: BlobStore;

  constructor(
    private readonly store: MediaStore,
    storage: BlobStore | StorageConfig,
    private readonly sources: MediaSources,
    private readonly audit?: AuditRecorder,
  ) {
    this.storage = 'put' in storage
        ? storage
      : createBlobStore(storage);
  }

  /** Deletes the replaced images nothing mentions any more. Call it once the change is saved. */
  release(urls: readonly unknown[]): Promise<void> {
    return this.store.releaseImages(this.storage, this.sources.imageColumns, urls);
  }

  /** Custom mappool cover image; URL is stored under `mappools.rules.coverUrl`. */
  async saveMappoolCover(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(this.sources.mappool(id), 'Mappool');
    const url = await this.saveAsset('mappool', 'cover', file);
    const before = await this.sources.mappool(id);
    if (!before) throw DomainError.notFound('Mappool not found');
    const rules: Record<string, unknown> = {
      ...asObject(before.rules),
      coverUrl: url,
      coverSource: 'custom',
    };
    delete rules.coverBeatmapId;
    const updated = await this.sources.updateMappool(id, { rules });
    await this.audit?.({
      action: 'mappool.upload_cover', entityType: 'mappool', entityId: String(id), before, after: updated,
    });
    await this.release([asObject(before.rules).coverUrl]);
    return { url, mappool: updated };
  }

  /** Upload an image into the portal media library (for block image/hero URLs). */
  async saveEditionPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(this.sources.edition(id), 'Edition');
    const url = await this.saveAsset('edition', 'cover', file);
    const edition = await this.sources.edition(id);
    if (!edition) throw DomainError.notFound('Edition not found');
    const portal = asObject(edition.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const updated = await this.sources.updateEdition(id, { portal: { ...portal, mediaLibrary: nextLibrary } });
    await this.audit?.({ action: 'edition.upload_media', entityType: 'edition', entityId: String(id), after: { url } });
    await this.release(droppedFrom(portal.mediaLibrary, nextLibrary));
    return { url, portal: updated?.portal ?? { ...portal, mediaLibrary: nextLibrary }, edition: withoutEditionSecrets(updated) };
  }

  /** Upload an image into the tournament hub portal media library. */
  async saveTournamentPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(this.sources.tournament(id), 'Tournament');
    const url = await this.saveAsset('tournament', 'cover', file);
    const tournament = await this.sources.tournament(id);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    const portal = asObject(settings.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const nextPortal = { ...portal, mediaLibrary: nextLibrary };
    const updated = await this.sources.updateTournament(id, { settings: { ...settings, portal: nextPortal } });
    await this.audit?.({ action: 'tournament.upload_media', entityType: 'tournament', entityId: String(id), after: { url } });
    await this.release(droppedFrom(portal.mediaLibrary, nextLibrary));
    return { url, portal: nextPortal, tournament: updated };
  }

  async saveTournamentAsset(id: number, kind: AssetKind, file: { buffer: Buffer; originalname: string }) {
    await this.assertExists(this.sources.tournament(id), 'Tournament');
    const url = await this.saveAsset('tournament', kind, file);
    const tournament = await this.sources.tournament(id);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const updated = await this.sources.patchTournamentSettings(id, { [kind]: url }, undefined, kind === 'icon' ? url : undefined);
    await this.audit?.({ action: 'tournament.upload_asset', entityType: 'tournament', entityId: String(id), after: { kind, url } });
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
    const before = await this.sources.team(id);
    if (!before) throw DomainError.notFound('Team not found');
    const updated = await this.sources.updateTeam(id, {
      logoUrl: url,
      settings: { ...asObject(before.settings), iconLibrary: nextIconLibrary(asObject(before.settings).iconLibrary, url) },
    });
    await this.release([before.logoUrl, ...droppedFrom(
      asObject(before.settings).iconLibrary, nextIconLibrary(asObject(before.settings).iconLibrary, url),
    )]);
    await this.audit?.({ actor_id: actorId, action: 'team.upload_icon', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamIcon(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const before = await this.sources.team(id);
    if (!before) throw DomainError.notFound('Team not found');
    const updated = await this.sources.updateTeam(id, { logoUrl: null });
    await this.release([before.logoUrl]);
    await this.audit?.({ actor_id: actorId, action: 'team.clear_icon', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return updated;
  }

  /** Upload a team banner/cover into `teams.settings.banner`. */
  async saveTeamBanner(id: number, file: { buffer: Buffer; originalname: string }, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const url = await this.saveAsset('team', 'banner', file);
    const before = await this.sources.team(id);
    if (!before) throw DomainError.notFound('Team not found');
    const updated = await this.sources.patchTeamSettings(id, { banner: url });
    await this.release([asObject(before.settings).banner]);
    await this.audit?.({ actor_id: actorId, action: 'team.upload_banner', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamBanner(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const before = await this.sources.team(id);
    if (!before) throw DomainError.notFound('Team not found');
    const updated = await this.sources.patchTeamSettings(id, {}, 'banner');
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
    const updated = await this.sources.updateWorkspace(id, {
      settings: {
        ...asObject(workspace.settings),
        iconUrl: url,
        iconLibrary: nextIconLibrary(asObject(workspace.settings).iconLibrary, url),
      },
    });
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
    const updated = await this.sources.updateWorkspace(id, { settings });
    await this.release([iconUrl]);
    await this.audit?.({ actor_id: actorId, action: 'team_workspace.clear_icon', entityType: 'team_workspace', entityId: String(id), before: workspace, after: updated });
    await this.emitUpdated('team-workspace', id, 'team-workspace.updated', updated, `team-workspace:${id}`);
    return updated;
  }

  async clearTournamentAsset(id: number, kind: AssetKind) {
    const tournament = await this.sources.tournament(id);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const updated = await this.sources.patchTournamentSettings(id, {}, kind, kind === 'icon' ? null : undefined);
    await this.audit?.({ action: 'tournament.clear_asset', entityType: 'tournament', entityId: String(id), after: { kind } });
    await this.release(tournamentAssetUrls(tournament, kind));
    return updated;
  }

  async applyThemeToTournament(id: number, theme: JsonObject) {
    const tournament = await this.sources.tournament(id);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    // `theme.colors` is the full ThemeColors palette: it replaces settings.colors so keys can be cleared.
    const hasColors = 'colors' in theme;
    const colors = pickThemeColors(theme.colors);
    const { colors: _colors, ...themeRest } = theme;
    const cleanTheme = sanitizeSiteTheme(themeRest);
    const existingTheme = asObject(settings.theme);
    const updated = await this.sources.updateTournament(id, {
      settings: {
        ...settings,
        theme: { ...existingTheme, ...cleanTheme },
        ...(hasColors ? { colors } : {}),
      },
    });
    await this.audit?.({ action: 'tournament.apply_theme', entityType: 'tournament', entityId: String(id), after: { theme: cleanTheme, ...(hasColors ? { colors } : {}) } });
    return updated;
  }

  private async assertExists(read: Promise<unknown>, label: string) {
    if (!await read) throw DomainError.notFound(`${label} not found`);
  }

  private async workspaceWithTeam(id: number) {
    const workspace = await this.sources.workspace(id);
    if (!workspace) throw DomainError.notFound('Workspace not found');
    return workspace;
  }

  private async assertTeamEditor(teamId: number, actorId?: string | number) {
    if (actorId == null) return;
    const userId = typeof actorId === 'number' ? actorId : Number(actorId);
    if (!Number.isFinite(userId)) throw DomainError.forbidden('Forbidden: invalid user');
    const team = await this.sources.team(teamId);
    if (team?.captain_id === userId) return;
    if (!await this.sources.isTeamPlayer(teamId, userId)) throw DomainError.forbidden('Forbidden: not a team member');
  }

  private async emitUpdated(
    aggregateType: string,
    id: number,
    type: string,
    payload: unknown,
    room: string,
  ) {
    if (!this.audit) return;
    await this.store.emitDomainEvent({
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
