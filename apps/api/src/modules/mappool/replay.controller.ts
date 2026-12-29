import {
  BadRequestException, Controller, Delete, Get, Param, Post, Query, Req, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MappoolService } from '@osutourney/mappool';
import { StaffCapability, StaffPermissionService } from '@osutourney/roster';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import type { AuthRequest } from '../identity/auth-request.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';

/** A replay of a long marathon map stays far below this. */
const MAX_REPLAY_BYTES = 5 * 1024 * 1024;

/** `.osr` files of the maps of a pool; `osuBeatmapId` names the map, proposed or selected. */
@Controller('mappools/:id/replays')
export class ReplayController {
  constructor(
    private readonly mappools: MappoolService,
    private readonly permissions: StaffPermissionService,
  ) {}

  @RequireStaffCapability(StaffCapability.ViewHiddenMappools)
  @Get()
  list(@Param('id') id: string, @Query('osuBeatmapId') osuBeatmapId: string) {
    return this.mappools.replays.list(requireEntityId(id), requireEntityId(osuBeatmapId, 'Beatmap'));
  }

  @RequireStaffCapability(StaffCapability.UploadReplays)
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_REPLAY_BYTES, files: 1 } }))
  upload(
    @Param('id') id: string,
    @Query('osuBeatmapId') osuBeatmapId: string,
    @Req() request: AuthRequest,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    if (!file?.buffer.length) throw new BadRequestException('Attach an .osr file');
    return this.mappools.replays.add(
      requireEntityId(id), requireEntityId(osuBeatmapId, 'Beatmap'), file.buffer, requireUserId(request.userId!),
    );
  }

  @RequireStaffCapability(StaffCapability.ViewHiddenMappools)
  @Delete(':replayId')
  async remove(@Param('id') id: string, @Param('replayId') replayId: string, @Req() request: AuthRequest) {
    const mappoolId = requireEntityId(id);
    const userId = requireUserId(request.userId!);
    const editionId = await this.mappools.editionOfPool(mappoolId);
    const manages = editionId != null
      && await this.permissions.hasCapability(editionId, userId, StaffCapability.ManageAll);
    return this.mappools.replays.remove(mappoolId, requireEntityId(replayId, 'Replay'), userId, manages);
  }
}
