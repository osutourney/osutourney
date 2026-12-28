import type { AppEnv } from '@osutourney/config';
import type { AuthConfig } from '@osutourney/identity';

/** The gateway only verifies tokens, so it needs no OAuth clients. */
export function authConfigFrom(env: AppEnv): AuthConfig {
  return {
    jwtSecret: env.JWT_SECRET,
    accessTtl: env.JWT_ACCESS_TTL,
    refreshTtl: env.JWT_REFRESH_TTL,
    production: env.NODE_ENV === 'production',
  };
}
