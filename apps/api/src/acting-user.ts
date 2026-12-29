import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { parseUserId } from '@osutourney/contracts/ids';

/**
 * The authenticated caller, as the id services expect. When the client also names a
 * user (legacy payloads), it must be the caller: nobody acts on behalf of someone else here.
 */
export function actingUserId(request: { userId?: string }, claimed?: string | number | null): number {
  const actor = parseUserId(request.userId);
  if (!actor) throw new UnauthorizedException('Authentication required');
  if (claimed != null && parseUserId(claimed) !== actor) {
    throw new ForbiddenException('You can only act on your own behalf');
  }
  return actor;
}
