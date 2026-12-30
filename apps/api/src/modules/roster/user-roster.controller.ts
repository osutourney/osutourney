import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  applyStaffMemberSchema,
  invitePlayerSchema,
  inviteResponseSchema,
  selfCreateTeamSchema,
  selfRegisterPlayerSchema,
} from '@osutourney/contracts';
import {
  APPEAL_MAX_FILES,
  APPEAL_MAX_FILE_BYTES,
  playerScreeningAppealSchema,
} from '@osutourney/contracts/screening-appeal';
import type { Request } from 'express';
import {
  EditionResolverService,
  RosterService,
  ScreeningAppealService,
  StaffPermissionService,
  guildAdminAccess,
} from '@osutourney/roster';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { DiscordLinkedGuard } from '../identity/discord-linked.guard.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { RosterObserver } from './roster-observer.js';

type AuthRequest = Request & { userId?: string };
type Upload = { buffer: Buffer; originalname: string };

function authUserId(request: AuthRequest): string {
  if (!request.userId) throw new UnauthorizedException('Authentication required');
  return request.userId;
}

@Controller('user')
export class UserRosterController {
  constructor(
    private readonly roster: RosterService,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
    private readonly appeals: ScreeningAppealService,
    private readonly observer: RosterObserver,
  ) {}

  @Get('editions/:editionId/me')
  @UseGuards(JwtAuthGuard)
  meInEdition(@Req() request: AuthRequest, @Param('editionId') editionId: string) {
    return this.roster.getMeInEdition(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
    );
  }

  /** Drives which edition surfaces the web shows. The backend guards stay the authority. */
  /** The player's own screening and appeal thread (never staff notes or the internal result). */
  @Get('editions/:editionId/screening')
  @UseGuards(JwtAuthGuard)
  async myScreening(@Req() request: AuthRequest, @Param('editionId') editionId: string) {
    const screening = await this.appeals.getMine(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
    );
    return { screening };
  }

  /** Multipart: `message` + up to APPEAL_MAX_FILES `files` (screenshots, clips, PDFs, replays). */
  @Post('editions/:editionId/screening/appeals')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FilesInterceptor('files', APPEAL_MAX_FILES, {
    limits: { fileSize: APPEAL_MAX_FILE_BYTES, files: APPEAL_MAX_FILES },
  }))
  async submitMyAppeal(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Body() body: unknown,
    @UploadedFiles() files: Upload[] = [],
  ) {
    const input = playerScreeningAppealSchema.parse(body);
    const screening = await this.appeals.submitAsPlayer({
      edition_id: requireEntityId(editionId, 'Edition'),
      user_id: requireUserId(authUserId(request)),
      message: input.message,
      files: files.map((file) => ({ name: file.originalname, buffer: file.buffer })),
    });
    return { screening };
  }

  /** Lean staff apply: creates an inactive staff_member pending host approval. */
  @Post('editions/:editionId/staff/apply')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  applyStaff(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Body() body: unknown,
  ) {
    const input = applyStaffMemberSchema.parse(body);
    return this.roster.applyStaffMember(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
      input.roles,
    );
  }

  /** Public portal: register as a player (also used for free agents — no team). */
  @Post('editions/:editionId/register')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  register(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Body() body: unknown,
  ) {
    const input = selfRegisterPlayerSchema.parse(body ?? {});
    return this.roster.selfRegisterPlayer(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
      {
        teamId: input.teamId != null ? requireEntityId(input.teamId, 'Team') : undefined,
        country: input.country,
        timezone: input.timezone,
      },
    );
  }

  /** Public portal: create a team when players form teams; caller becomes captain and the members get invites. */
  @Post('editions/:editionId/teams')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  createTeam(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Body() body: unknown,
  ) {
    const input = selfCreateTeamSchema.parse(body ?? {});
    return this.roster.selfCreateTeam(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
      input,
    );
  }

  /** Captain invites one more player. */
  @Post('editions/:editionId/invites')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  invitePlayer(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Body() body: unknown,
  ) {
    return this.roster.invitePlayer(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
      invitePlayerSchema.parse(body).member,
    );
  }

  /** A free agent asks to join a team; joins at once when the captain had already invited them. */
  @Post('editions/:editionId/teams/:teamId/join-requests')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  async requestToJoin(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Param('teamId') teamId: string,
  ) {
    const invite = await this.roster.requestToJoin(
      requireEntityId(editionId, 'Edition'),
      requireUserId(authUserId(request)),
      requireEntityId(teamId, 'Team'),
    );
    if (invite?.status === 'accepted') {
      await this.observer.teamJoined(Number(invite.team_id), Number(invite.user_id));
    }
    return invite;
  }

  /** `response`: accept or reject an invite (or join request), or cancel the one you sent. */
  @Post('team-invites/:id/:response')
  @UseGuards(JwtAuthGuard, DiscordLinkedGuard)
  async respondInvite(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Param('response') response: string,
  ) {
    const invite = await this.roster.respondInvite(
      requireEntityId(id, 'Invite'),
      requireUserId(authUserId(request)),
      inviteResponseSchema.parse(response),
    );
    if (invite?.status === 'accepted') {
      await this.observer.teamJoined(Number(invite.team_id), Number(invite.user_id));
    }
    return invite;
  }

  @Get('editions/:editionId/capabilities')
  @UseGuards(JwtAuthGuard)
  async capabilities(@Req() request: AuthRequest, @Param('editionId') editionId: string) {
    const edition_id = requireEntityId(editionId, 'Edition');
    const userId = authUserId(request);
    const access = await this.permissions.getAccess(edition_id, requireUserId(userId));
    if (access?.capabilities.includes('manageAll')) return access;

    // Host guild admins keep full control of their editions (see StaffCapabilityGuard).
    const { hostGuildId } = await this.editions.resolveScopeTarget('edition', edition_id);
    if (hostGuildId && await this.guildAdmin.isGuildAdmin(userId, hostGuildId)) {
      return guildAdminAccess(access);
    }
    if (!access) throw new ForbiddenException('Not staff in this edition');
    return access;
  }
}
