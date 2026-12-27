import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { TEAM_ACCESS_KEY, type TeamAccessOptions } from './team-access.constants.js';
import { TeamAccessGuard } from './team-access.guard.js';

/** Restricts a route to the team's own members/captain (staff with `options.staff` may override). */
export function TeamAccess(options: TeamAccessOptions) {
  return applyDecorators(SetMetadata(TEAM_ACCESS_KEY, options), UseGuards(JwtAuthGuard, TeamAccessGuard));
}
