import type { Request } from 'express';
import type { ApiKeyAuthContext } from '@osutourney/identity';

export type AuthRequest = Request & {
  userId?: string;
  auth?: ApiKeyAuthContext | { kind: 'jwt'; userId: string };
};
