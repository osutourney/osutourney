import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { CommunityService, FollowService } from '@osutourney/community';
import {
  castVoteSchema, communitySubjectSchema, createCommentSchema, followTargetSchema, hideCommentSchema, updateCommentSchema,
} from '@osutourney/contracts';
import { requireEntityId, requireUserId } from '../../entity-id.js';
import type { AuthRequest } from '../identity/auth-request.js';
import { JwtAuthGuard } from '../identity/identity.module.js';

/** Threads and votes of any subject; the subject's policy decides who may do what. */
@UseGuards(JwtAuthGuard)
@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  // Fixed `comments/...` routes first: `:type/:key/...` would take them.
  @Patch('comments/:id')
  edit(@Param('id') id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.community.updateComment(requireEntityId(id, 'Comment'), userOf(request), updateCommentSchema.parse(body));
  }

  @Delete('comments/:id')
  remove(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.community.deleteComment(requireEntityId(id, 'Comment'), userOf(request));
  }

  @Post('comments/:id/hidden')
  hide(@Param('id') id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.community.setHidden(requireEntityId(id, 'Comment'), userOf(request), hideCommentSchema.parse(body).hidden);
  }

  @Post('comments/:id/vote')
  voteComment(@Param('id') id: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.community.castCommentVote(requireEntityId(id, 'Comment'), userOf(request), castVoteSchema.parse(body).value);
  }

  @Post(':type/:key/comments')
  comment(@Param('type') type: string, @Param('key') key: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.community.addComment(subject(type, key), userOf(request), createCommentSchema.parse(body));
  }

  @Post(':type/:key/vote')
  vote(@Param('type') type: string, @Param('key') key: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.community.castVote(subject(type, key), userOf(request), castVoteSchema.parse(body).value);
  }
}

/** What the signed-in user wants to hear about. */
@UseGuards(JwtAuthGuard)
@Controller('community/follows')
export class FollowController {
  constructor(private readonly follows: FollowService) {}

  @Get()
  list(@Req() request: AuthRequest) {
    return this.follows.list(userOf(request));
  }

  @Put(':type/:id')
  follow(@Param('type') type: string, @Param('id') id: string, @Req() request: AuthRequest) {
    return this.follows.follow(userOf(request), followTargetSchema.parse({ type, id }));
  }

  @Delete(':type/:id')
  unfollow(@Param('type') type: string, @Param('id') id: string, @Req() request: AuthRequest) {
    return this.follows.unfollow(userOf(request), followTargetSchema.parse({ type, id }));
  }
}

/** People talk here: an API key or a client token is not one. */
function userOf(request: AuthRequest): number {
  if (request.auth?.kind !== 'jwt') throw new ForbiddenException('Sign in to take part');
  return requireUserId(request.userId!);
}

function subject(type: string, key: string) {
  return communitySubjectSchema.parse({ type, key });
}
