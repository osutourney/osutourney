import type { ApiEnv } from '@osutourney/config';
import type { AuthConfig } from '@osutourney/identity';

export function authConfigFrom(env: ApiEnv): AuthConfig {
  return {
    jwtSecret: env.JWT_SECRET,
    accessTtl: env.JWT_ACCESS_TTL,
    refreshTtl: env.JWT_REFRESH_TTL,
    production: env.NODE_ENV === 'production',
    oauth: {
      discord: { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, redirectUri: env.DISCORD_REDIRECT_URI },
      osu: { clientId: env.OSU_CLIENT_ID, clientSecret: env.OSU_CLIENT_SECRET, redirectUri: env.OSU_REDIRECT_URI },
    },
  };
}
