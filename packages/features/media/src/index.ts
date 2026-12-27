import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { emitDomainEvent, type AuditRecorder } from '@osutourney/audit';
import { asRecord, pickThemeColors, sanitizeSiteTheme } from '@osutourney/contracts';
import { editions, mappools, players, teamWorkspaces, teams, tournaments, type DbPair } from '@osutourney/database';
import { and, eq } from 'drizzle-orm';
import { withoutEditionSecrets } from '@osutourney/contracts';
import { optimizeImageAsset, type AssetKind } from './optimize.js';
import {
  createBlobStore, type BlobStore, type StorageConfig,
} from './storage.js';
import { DomainError } from '@osutourney/domain-kit';

export {
  BlobgateStore, createBlobStore, loadStorageConfig, LocalDiskStorage,
  type BlobStore, type StorageConfig,
} from './storage.js';
export { optimizeImageAsset, type AssetKind } from './optimize.js';

type JsonObject = Record<string, unknown>;

export class MediaService {
  private readonly storage: BlobStore;

  constructor(
    private readonly db: DbPair,
    storage?: BlobStore | StorageConfig,
    private readonly audit?: AuditRecorder,
  ) {
    this.storage = !storage
      ? createBlobStore()
      : 'put' in storage
        ? storage
        : createBlobStore(storage);
  }

  async saveEditionAsset(id: number, kind: AssetKind, file: { buffer: Buffer; originalname: string }) {
    const url = await this.saveAsset('edition', kind, file);
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, id)).limit(1);
    if (!edition) throw DomainError.notFound('Edition not found');
    const [updated] = await this.db.dbWrite.update(editions).set({
      portal: { ...asObject(edition.portal), [kind]: url },
      updatedAt: new Date(),
    }).where(eq(editions.id, id)).returning();
    return withoutEditionSecrets(updated);
  }

  /** Custom mappool cover image; URL is stored under `mappools.rules.coverUrl`. */
  async saveMappoolCover(id: number, file: { buffer: Buffer; originalname: string }) {
    const url = await this.saveAsset('mappool', 'cover', file);
    const [before] = await this.db.dbRead.select().from(mappools).where(eq(mappools.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Mappool not found');
    const rules: Record<string, unknown> = {
      ...asObject(before.rules),
      coverUrl: url,
      coverSource: 'custom',
    };
    delete rules.coverBeatmapId;
    const [updated] = await this.db.dbWrite.update(mappools).set({
      rules,
      updatedAt: new Date(),
    }).where(eq(mappools.id, id)).returning();
    await this.audit?.({
      action: 'mappool.upload_cover', entityType: 'mappool', entityId: String(id), before, after: updated,
    });
    return { url, mappool: updated };
  }

  /** Upload an image into the portal media library (for block image/hero URLs). */
  async saveEditionPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    const url = await this.saveAsset('edition', 'cover', file);
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, id)).limit(1);
    if (!edition) throw DomainError.notFound('Edition not found');
    const portal = asObject(edition.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const [updated] = await this.db.dbWrite.update(editions).set({
      portal: { ...portal, mediaLibrary: nextLibrary },
      updatedAt: new Date(),
    }).where(eq(editions.id, id)).returning();
    return { url, portal: updated?.portal ?? { ...portal, mediaLibrary: nextLibrary }, edition: withoutEditionSecrets(updated) };
  }

  /** Upload an image into the tournament hub portal media library. */
  async saveTournamentPortalMedia(id: number, file: { buffer: Buffer; originalname: string }) {
    const url = await this.saveAsset('tournament', 'cover', file);
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    const portal = asObject(settings.portal);
    const nextLibrary = nextIconLibrary(portal.mediaLibrary, url);
    const nextPortal = { ...portal, mediaLibrary: nextLibrary };
    const [updated] = await this.db.dbWrite.update(tournaments).set({
      settings: { ...settings, portal: nextPortal },
      updatedAt: new Date(),
    }).where(eq(tournaments.id, id)).returning();
    return { url, portal: nextPortal, tournament: updated };
  }

  async saveTournamentAsset(id: number, kind: AssetKind, file: { buffer: Buffer; originalname: string }) {
    const url = await this.saveAsset('tournament', kind, file);
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const [updated] = await this.db.dbWrite.update(tournaments).set({
      ...(kind === 'icon' ? { logoUrl: url } : {}),
      settings: { ...asObject(tournament.settings), [kind]: url },
      updatedAt: new Date(),
    }).where(eq(tournaments.id, id)).returning();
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
    const [updated] = await this.db.dbWrite.update(teams).set({
      logoUrl: url,
      settings: { ...asObject(before.settings), iconLibrary: nextIconLibrary(asObject(before.settings).iconLibrary, url) },
      updatedAt: new Date(),
    }).where(eq(teams.id, id)).returning();
    await this.audit?.({ actor_id: actorId, action: 'team.upload_icon', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamIcon(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const [updated] = await this.db.dbWrite.update(teams).set({ logoUrl: null, updatedAt: new Date() })
      .where(eq(teams.id, id)).returning();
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
    const [updated] = await this.db.dbWrite.update(teams).set({
      settings: { ...asObject(before.settings), banner: url },
      updatedAt: new Date(),
    }).where(eq(teams.id, id)).returning();
    await this.audit?.({ actor_id: actorId, action: 'team.upload_banner', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return { url, team: updated };
  }

  async clearTeamBanner(id: number, actorId?: string | number) {
    await this.assertTeamEditor(id, actorId);
    const [before] = await this.db.dbRead.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!before) throw DomainError.notFound('Team not found');
    const settings = { ...asObject(before.settings) };
    delete settings.banner;
    const [updated] = await this.db.dbWrite.update(teams).set({ settings, updatedAt: new Date() })
      .where(eq(teams.id, id)).returning();
    await this.audit?.({ actor_id: actorId, action: 'team.clear_banner', entityType: 'team', entityId: String(id), before, after: updated });
    await this.emitUpdated('team', id, 'team.updated', updated, `team:${id}`);
    return updated;
  }

  /** Upload a workspace icon; stored in workspace settings so PATCH stays canonical. */
  async saveWorkspaceIcon(id: number, file: { buffer: Buffer; originalname: string }, actorId?: string | number) {
    const workspace = await this.workspaceWithTeam(id);
    await this.assertTeamEditor(workspace.team_id, actorId);
    const url = await this.saveAsset('team-workspace', 'icon', file);
    const [updated] = await this.db.dbWrite.update(teamWorkspaces).set({
      settings: {
        ...asObject(workspace.settings),
        iconUrl: url,
        iconLibrary: nextIconLibrary(asObject(workspace.settings).iconLibrary, url),
      },
      updatedAt: new Date(),
    }).where(eq(teamWorkspaces.id, id)).returning();
    await this.audit?.({ actor_id: actorId, action: 'team_workspace.upload_icon', entityType: 'team_workspace', entityId: String(id), before: workspace, after: updated });
    await this.emitUpdated('team-workspace', id, 'team-workspace.updated', updated, `team-workspace:${id}`);
    return { url, workspace: updated };
  }

  async clearWorkspaceIcon(id: number, actorId?: string | number) {
    const workspace = await this.workspaceWithTeam(id);
    await this.assertTeamEditor(workspace.team_id, actorId);
    const settings = asObject(workspace.settings);
    delete settings.iconUrl;
    const [updated] = await this.db.dbWrite.update(teamWorkspaces).set({ settings, updatedAt: new Date() })
      .where(eq(teamWorkspaces.id, id)).returning();
    await this.audit?.({ actor_id: actorId, action: 'team_workspace.clear_icon', entityType: 'team_workspace', entityId: String(id), before: workspace, after: updated });
    await this.emitUpdated('team-workspace', id, 'team-workspace.updated', updated, `team-workspace:${id}`);
    return updated;
  }

  async clearEditionAsset(id: number, kind: AssetKind) {
    const [edition] = await this.db.dbRead.select().from(editions).where(eq(editions.id, id)).limit(1);
    if (!edition) throw DomainError.notFound('Edition not found');
    const portal = asObject(edition.portal);
    delete portal[kind];
    const [updated] = await this.db.dbWrite.update(editions).set({
      portal, updatedAt: new Date(),
    }).where(eq(editions.id, id)).returning();
    return withoutEditionSecrets(updated);
  }

  async clearTournamentAsset(id: number, kind: AssetKind) {
    const [tournament] = await this.db.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!tournament) throw DomainError.notFound('Tournament not found');
    const settings = asObject(tournament.settings);
    delete settings[kind];
    const [updated] = await this.db.dbWrite.update(tournaments).set({
      ...(kind === 'icon' ? { logoUrl: null } : {}),
      settings,
      updatedAt: new Date(),
    }).where(eq(tournaments.id, id)).returning();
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
    const [updated] = await this.db.dbWrite.update(tournaments).set({
      settings: {
        ...settings,
        theme: { ...existingTheme, ...cleanTheme },
        ...(hasColors ? { colors } : {}),
      },
      updatedAt: new Date(),
    }).where(eq(tournaments.id, id)).returning();
    return updated;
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
