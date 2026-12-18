import {
  Body, Controller, Delete, ForbiddenException, Inject, Param, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BillingService } from '@osutourney/billing';
import type { Database } from '@osutourney/database';
import { mappools } from '@osutourney/database';
import { type AssetKind, type FontRole, MediaService } from '@osutourney/media';
import { StaffCapability } from '@osutourney/roster';
import { eq } from 'drizzle-orm';
import { assertEditionDonorAccess, assertTournamentDonorAccess } from '../../billing-gates.js';
import { DB_READ } from '../data.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';

type Upload = { buffer: Buffer; originalname: string };
type AuthRequest = { userId?: string };

async function withForbidden<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Forbidden')) {
      throw new ForbiddenException(error.message);
    }
    throw error;
  }
}

@Controller('dashboard')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly billing: BillingService,
    @Inject(DB_READ) private readonly dbRead: Database,
  ) {}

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
    return this.media.saveTournamentAsset(requireEntityId(id), parseAsset(asset), requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('tournaments/:id/:asset')
  clearTournamentAsset(@Param('id') id: string, @Param('asset') asset: string) {
    return this.media.clearTournamentAsset(requireEntityId(id), parseAsset(asset));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('tournaments/:id/fonts/:role')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  async saveTournamentFont(
    @Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload,
  ) {
    const tournamentId = requireEntityId(id);
    await assertTournamentDonorAccess(this.billing, this.dbRead, tournamentId);
    return this.media.saveTournamentFont(tournamentId, parseFontRole(role), requiredFile(file), request.userId);
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('tournaments/:id/fonts/:role')
  async clearTournamentFont(@Param('id') id: string, @Param('role') role: string, @Req() request: AuthRequest) {
    const tournamentId = requireEntityId(id);
    await assertTournamentDonorAccess(this.billing, this.dbRead, tournamentId);
    return this.media.clearTournamentFont(tournamentId, parseFontRole(role), request.userId);
  }

  @RequireStaffCapability(StaffCapability.ModifyMappools)
  @Post('mappools/:id/cover')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async saveMappoolCover(@Param('id') id: string, @UploadedFile() file?: Upload) {
    const mappoolId = requireEntityId(id);
    const [pool] = await this.dbRead.select({ edition_id: mappools.edition_id })
      .from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
    if (pool?.edition_id) await assertEditionDonorAccess(this.billing, this.dbRead, pool.edition_id);
    return this.media.saveMappoolCover(mappoolId, requiredFile(file));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('tournaments/:id/theme')
  applyTournamentTheme(@Param('id') id: string, @Body() body: { theme?: Record<string, unknown> } & Record<string, unknown>) {
    const theme = body?.theme ?? body ?? {};
    return this.media.applyThemeToTournament(requireEntityId(id), theme);
  }

  @UseGuards(JwtAuthGuard)
  @Post('teams/:id/icon')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTeamIcon(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return withForbidden(() => this.media.saveTeamIcon(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? '')));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('teams/:id/icon')
  clearTeamIcon(@Param('id') id: string, @Req() request: AuthRequest) {
    return withForbidden(() => this.media.clearTeamIcon(requireEntityId(id), requireUserId(request.userId ?? '')));
  }

  @UseGuards(JwtAuthGuard)
  @Post('teams/:id/banner')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveTeamBanner(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return withForbidden(() => this.media.saveTeamBanner(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? '')));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('teams/:id/banner')
  clearTeamBanner(@Param('id') id: string, @Req() request: AuthRequest) {
    return withForbidden(() => this.media.clearTeamBanner(requireEntityId(id), requireUserId(request.userId ?? '')));
  }

  @UseGuards(JwtAuthGuard)
  @Post('team-workspaces/:id/icon')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  saveWorkspaceIcon(@Param('id') id: string, @Req() request: AuthRequest, @UploadedFile() file?: Upload) {
    return withForbidden(() => this.media.saveWorkspaceIcon(requireEntityId(id), requiredFile(file), requireUserId(request.userId ?? '')));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('team-workspaces/:id/icon')
  clearWorkspaceIcon(@Param('id') id: string, @Req() request: AuthRequest) {
    return withForbidden(() => this.media.clearWorkspaceIcon(requireEntityId(id), requireUserId(request.userId ?? '')));
  }
}

function parseAsset(value: string): AssetKind {
  if (value === 'icon' || value === 'cover' || value === 'banner' || value === 'favicon' || value === 'background') {
    return value;
  }
  throw new Error('Unsupported asset kind');
}

function parseFontRole(value: string): FontRole {
  if (value === 'body' || value === 'heading') return value;
  throw new Error('Unsupported font role');
}

function requiredFile(file?: Upload): Upload {
  if (!file) throw new Error('Multipart file field is required');
  return file;
}
