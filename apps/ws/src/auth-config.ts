import type { WsEnv } from '@osutourney/config';
import type { AuthConfig } from '@osutourney/identity';

/** The gateway only verifies tokens, so it needs no OAuth clients. */
export function authConfigFrom(env: WsEnv): AuthConfig {
  return {
    jwtSecret: env.JWT_SECRET,
    accessTtl: env.JWT_ACCESS_TTL,
    refreshTtl: env.JWT_REFRESH_TTL,
    production: env.NODE_ENV === 'production',
    // Only to renew a Discord token: nobody signs in here.
    oauth: {
      discord: { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, redirectUri: '' },
      osu: { clientId: '', clientSecret: '', redirectUri: '' },
    },
  };
}
