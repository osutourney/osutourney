import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import {
  saveTeamDraftSchema,
  teamDraftActionSchema,
  teamDraftCaptainSchema,
  teamDraftPickSchema,
} from '@osutourney/contracts/team-draft';
import { StaffCapability, TeamDraftService } from '@osutourney/roster';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { DiscordRoleSyncService } from './discord-role-sync.service.js';
import { RequireStaffCapability } from './require-staff-capability.decorator.js';

type AuthRequest = { userId?: string };

function actorId(request: AuthRequest): number {
  if (!request.userId) throw new UnauthorizedException('Authentication required');
  return requireUserId(request.userId);
}

/** Captain drafts, run by staff. */
@Controller('dashboard/editions/:editionId/drafts')
export class TeamDraftController {
  constructor(
    private readonly drafts: TeamDraftService,
    private readonly discordRoles: DiscordRoleSyncService,
  ) {}

  @Get()
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  list(@Param('editionId') editionId: string) {
    return this.drafts.list(requireEntityId(editionId, 'Edition'), { includeSetup: true });
  }

  @Post()
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  create(@Param('editionId') editionId: string, @Body() body: unknown) {
    return this.drafts.create(requireEntityId(editionId, 'Edition'), saveTeamDraftSchema.parse(body));
  }

  @Get(':draftId')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  get(@Param('editionId') editionId: string, @Param('draftId') draftId: string) {
    return this.drafts.get(requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'), { includeSetup: true });
  }

  @Patch(':draftId')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  update(@Param('editionId') editionId: string, @Param('draftId') draftId: string, @Body() body: unknown) {
    return this.drafts.update(
      requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'), saveTeamDraftSchema.parse(body),
    );
  }

  @Delete(':draftId')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  remove(@Param('editionId') editionId: string, @Param('draftId') draftId: string) {
    return this.drafts.remove(requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'));
  }

  /** Staff picks for the captain on turn. */
  @Post(':draftId/pick')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  pick(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Param('draftId') draftId: string,
    @Body() body: unknown,
  ) {
    return this.drafts.pick(
      requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'),
      teamDraftPickSchema.parse(body), { user_id: actorId(request), staff: true },
    );
  }

  @Post(':draftId/captain')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async replaceCaptain(
    @Param('editionId') editionId: string,
    @Param('draftId') draftId: string,
    @Body() body: unknown,
  ) {
    const draft = await this.drafts.replaceCaptain(
      requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'), teamDraftCaptainSchema.parse(body),
    );
    return { draft, leftOut: [] };
  }

  /** `shuffle`, `start`, `pause`, `resume`, `undo` or `finish` (creates the teams). */
  @Post(':draftId/:action')
  @RequireStaffCapability(StaffCapability.ManageScopedRoster)
  async run(
    @Param('editionId') editionId: string,
    @Param('draftId') draftId: string,
    @Param('action') action: string,
  ) {
    const edition_id = requireEntityId(editionId, 'Edition');
    const id = requireEntityId(draftId, 'Draft');
    const name = teamDraftActionSchema.parse(action);
    if (name !== 'finish') return { draft: await this.drafts[name](edition_id, id), leftOut: [] };
    const { draft, team_ids, leftOut } = await this.drafts.finish(edition_id, id);
    void this.syncTeamRoles(team_ids);
    return { draft, leftOut };
  }

  /** One team at a time: Discord limits how fast roles are created. */
  private async syncTeamRoles(team_ids: number[]) {
    for (const team_id of team_ids) {
      try {
        await this.discordRoles.assignTeamRoleToMembers(team_id);
      } catch (error) {
        console.warn('Discord role of a drafted team failed', team_id, error);
      }
    }
  }
}

/** The draft as captains, players and streams see it. */
@Controller('site/editions/:editionId/drafts')
export class SiteTeamDraftController {
  constructor(private readonly drafts: TeamDraftService) {}

  @Get()
  list(@Param('editionId') editionId: string) {
    return this.drafts.list(requireEntityId(editionId, 'Edition'));
  }

  @Get(':draftId')
  get(@Param('editionId') editionId: string, @Param('draftId') draftId: string) {
    return this.drafts.get(requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'));
  }
}

@Controller('user/editions/:editionId/drafts')
export class UserTeamDraftController {
  constructor(private readonly drafts: TeamDraftService) {}

  @Post(':draftId/pick')
  @UseGuards(JwtAuthGuard)
  pick(
    @Req() request: AuthRequest,
    @Param('editionId') editionId: string,
    @Param('draftId') draftId: string,
    @Body() body: unknown,
  ) {
    return this.drafts.pick(
      requireEntityId(editionId, 'Edition'), requireEntityId(draftId, 'Draft'),
      teamDraftPickSchema.parse(body), { user_id: actorId(request), staff: false },
    );
  }
}
