import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import type { StaffCapability } from '@osutourney/roster';
import { JwtAuthGuard } from '../identity/identity.module.js';
import {
  STAFF_CAPABILITY_KEY,
  STAFF_LOBBY_ROLE_KEY,
} from './staff-capability.constants.js';
import { StaffCapabilityGuard } from './staff-capability.guard.js';

/** Static capability, or `lobbyRole` to derive it from the `:role` route param. */
export function RequireStaffCapability(
  capability: StaffCapability | 'lobbyRole',
) {
  const key = capability === 'lobbyRole' ? STAFF_LOBBY_ROLE_KEY : STAFF_CAPABILITY_KEY;
  const value = capability === 'lobbyRole' ? true : capability;
  return applyDecorators(
    SetMetadata(key, value),
    UseGuards(JwtAuthGuard, StaffCapabilityGuard),
  );
}
