import { applyDecorators, UseGuards } from '@nestjs/common';
import type { PlatformRole } from '@osutourney/contracts/platform-features';
import { JwtAuthGuard } from '../identity/identity.module.js';
import { PlatformMemberGuard, PlatformRoleGuard, PlatformRoles } from './platform.controller.js';

/** Authenticated platform member holding one of `roles`; use on operational endpoints. */
export function PlatformAdminOnly(...roles: PlatformRole[]) {
  return applyDecorators(UseGuards(JwtAuthGuard, PlatformMemberGuard, PlatformRoleGuard), PlatformRoles(...roles));
}
