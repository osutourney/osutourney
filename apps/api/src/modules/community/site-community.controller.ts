import { Controller, Get, NotFoundException, Param, Req, UseGuards } from '@nestjs/common';
import { CommunityService, FeedbackPlaces } from '@osutourney/community';
import { communitySubjectSchema } from '@osutourney/contracts/community';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import type { AuthRequest } from '../identity/auth-request.js';
import { OptionalJwtAuthGuard } from '../identity/identity.module.js';

/** Reading threads, signed in or not: the subject's policy says who sees what. */
@UseGuards(OptionalJwtAuthGuard)
@Controller('site/community')
export class SiteCommunityController {
  constructor(
    private readonly community: CommunityService,
    private readonly places: FeedbackPlaces,
  ) {}

  @Get('tournaments/:id/overview')
  async overview(@Param('id') id: string) {
    const overview = await this.places.overview(requireEntityId(id), this.community);
    if (!overview) throw new NotFoundException('This tournament takes no public feedback');
    return overview;
  }

  @Get(':type/:key/thread')
  thread(@Param('type') type: string, @Param('key') key: string, @Req() request: AuthRequest) {
    const viewer = request.auth?.kind === 'jwt' ? requireUserId(request.userId!) : null;
    return this.community.thread(communitySubjectSchema.parse({ type, key }), viewer);
  }
}
