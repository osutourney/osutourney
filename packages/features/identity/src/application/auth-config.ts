/** What authentication needs from its process. The app maps its environment onto this at boot. */
export type AuthConfig = {
  jwtSecret: string;
  accessTtl: string;
  refreshTtl: string;
  /** Cookies only over HTTPS, and no weak secret. */
  production: boolean;
  oauth?: {
    discord: OAuthClient;
    osu: OAuthClient;
  };
};

export type OAuthClient = { clientId: string; clientSecret: string; redirectUri: string };

let current: AuthConfig | undefined;

export function configureAuth(config: AuthConfig): void {
  current = config;
}

export function authConfig(): AuthConfig {
  if (!current) throw new Error('Authentication is not configured: call configureAuth at boot');
  return current;
}

export function requireSetting(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
