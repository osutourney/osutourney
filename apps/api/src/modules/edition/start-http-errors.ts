import { ConflictException } from '@nestjs/common';
import { PendingAppealsError } from '@osutourney/edition';

/** Starting the tournament is a precondition failure (409), not a server error. */
export async function withStartErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof PendingAppealsError) throw new ConflictException(error.message);
    throw error;
  }
}