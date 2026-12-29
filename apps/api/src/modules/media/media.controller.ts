import { applyThemeSchema } from '@osutourney/contracts';
import {
  Body, Controller, Delete, Inject, Param, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors, BadRequestException
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { invalidateTournamentReads } from '@osutourney/audit';
import { listTournamentEditionIds } from '@osutourney/edition';
import { BillingService } from '@osutourney/billing';
import type { Database } from '@osutourney/database';
import { type AssetKind, MediaService } from '@osutourney/media';
import { StaffCapability } from '@osutourney/roster';
import { readMappool } from '@osutourney/mappool';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import { DB_READ } from '../data.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';

type Upload = { buffer: Buffer; originalname: string };
type AuthRequest = { userId?: string };

@Controller('dashboard')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly billing: BillingService,
    @Inject(DB_READ) private readonly dbRead: Database,
  ) {}

  /** Public pages cache the tournament and its editions: a new image shows right away. */
  private async refreshing<T>(tournamentId: number, write: Promise<T>): Promise<T> {
    const result = await write;
    await invalidateTournamentReads(tournamentId, await listTournamentEditionIds(this.dbRead, tournamentId));
    return result;
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('editions/:id/media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveEditionPortalMedia(@Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.media.saveEditionPortalMedia(requireEntityId(id), requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('editions/:id/:asset')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveEditionAsset(@Param('id') id: string, @Param('asset') asset: string, @UploadedFile() file?: Upload) {
    return this.media.saveEditionAsset(requireEntityId(id), parseAsset(asset), requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('editions/:id/:asset')
  clearEditionAsset(@Param('id') id: string, @Param('asset') asset: string) {
    return this.media.clearEditionAsset(requireEntityId(id), parseAsset(asset));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('tournaments/:id/media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTournamentPortalMedia(@Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.media.saveTournamentPortalMedia(requireEntityId(id), requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('tournaments/:id/:asset')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTournamentAsset(@Param('id') id: string, @Param('asset') asset: string, @UploadedFile() file?: Upload) {
    const tournamentId = requireEntityId(id);
    return this.refreshing(tournamentId, this.media.saveTournamentAsset(tournamentId, parseAsset(asset), requiredFile(file)));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('tournaments/:id/:asset')
  clearTournamentAsset(@Param('id') id: string, @Param('asset') asset: string) {
    const tournamentId = requireEntityId(id);
    return this.refreshing(tournamentId, this.media.clearTournamentAsset(tournamentId, parseAsset(asset)));
  }

  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post('mappools/:id/cover')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async saveMappoolCover(@Param('id') id: string, @UploadedFile() file?: Upload) {
    const mappoolId = requireEntityId(id);
    const pool = await readMappool(this.dbRead, mappoolId);
    if (pool?.edition_id) await assertEditionDonorAccess(this.billing, this.dbRead, pool.edition_id);
    return this.media.saveMappoolCover(mappoolId, requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('tournaments/:id/theme')
  applyTournamentTheme(@Param('id') id: string, @Body() body: unknown) {
    const input = applyThemeSchema.parse(body ?? {});
    const theme = applyThemeSchema.parse(input.theme ?? input);
    const tournamentId = requireEntityId(id);
    return this.refreshing(tournamentId, this.media.applyThemeToTournament(tournamentId, theme));
  }

  @UseGuards(JwtAuthGuard)
  @Post('teams/:id/icon')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTeamIcon(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return this.media.saveTeamIcon(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? ''));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('teams/:id/icon')
  clearTeamIcon(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.media.clearTeamIcon(requireEntityId(id), requireUserId(request.userId ?? ''));
  }

  @UseGuards(JwtAuthGuard)
  @Post('teams/:id/banner')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTeamBanner(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return this.media.saveTeamBanner(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? ''));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('teams/:id/banner')
  clearTeamBanner(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.media.clearTeamBanner(requireEntityId(id), requireUserId(request.userId ?? ''));
  }

  @UseGuards(JwtAuthGuard)
  @Post('team-workspaces/:id/icon')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveWorkspaceIcon(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return this.media.saveWorkspaceIcon(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? ''));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('team-workspaces/:id/icon')
  clearWorkspaceIcon(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.media.clearWorkspaceIcon(requireEntityId(id), requireUserId(request.userId ?? ''));
  }
}

function parseAsset(value: string): AssetKind {
  if (value === 'icon' || value === 'cover' || value === 'banner' || value === 'favicon' || value === 'background') {
    return value;
  }
  throw new BadRequestException('Unsupported asset kind');
}

function requiredFile(file?: Upload): Upload {
  if (!file) throw new BadRequestException('Multipart file field is required');
  return file;
}
