import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RosterError } from '@osutourney/roster';

/** Maps appeal domain errors to HTTP; anything unexpected keeps propagating as a 500. */
export async function withAppealErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!(error instanceof RosterError)) throw error;
    if (error.code === 'NOT_FOUND') throw new NotFoundException(error.message);
    if (error.code === 'INVALID_STATE') throw new ConflictException(error.message);
    if (error.code === 'FILE_INVALID') throw new BadRequestException(error.message);
    throw error;
  }
}
