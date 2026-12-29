import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { CommunityService } from '@osutourney/community';
import {
  castVoteSchema, communitySubjectSchema, createCommentSchema, hideCommentSchema, updateCommentSchema,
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

  @Get(':type/:key/thread')
  thread(@Param('type') type: string, @Param('key') key: string, @Req() request: AuthRequest) {
    return this.community.thread(subject(type, key), userOf(request));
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

/** People talk here: an API key or a client token is not one. */
function userOf(request: AuthRequest): number {
  if (request.auth?.kind !== 'jwt') throw new ForbiddenException('Sign in to take part');
  return requireUserId(request.userId!);
}

function subject(type: string, key: string) {
  return communitySubjectSchema.parse({ type, key });
}
