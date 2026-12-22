import type { Request } from 'express';
import type { ApiKeyAuthContext, ClientTokenAuthContext } from '@osutourney/identity';

export type AuthRequest = Request & {
  userId?: string;
  auth?: ApiKeyAuthContext | ClientTokenAuthContext | { kind: 'jwt'; userId: string };
};
