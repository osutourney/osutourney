import { parseUserId } from '@osutourney/contracts/ids';
import type { UserRepository } from '../domain/index.js';
import { refreshDiscordTokens } from './oauth.js';
import { decryptSecret } from './token-crypto.js';

const EXPIRY_MARGIN_MS = 60_000;
const inFlight = new Map<number, Promise<string | null>>();

function readTokens(user: { profile: unknown } | undefined) {
  const profile = (user?.profile ?? {}) as Record<string, unknown>;
  const bag = (profile.discordTokens ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const access = text(bag.accessToken) || text(bag.access_token);
  const refresh = text(bag.refreshToken) || text(bag.refresh_token);
  const expiresAt = Date.parse(text(bag.expiresAt));
  return { access, refresh, expired: Number.isFinite(expiresAt) && expiresAt - EXPIRY_MARGIN_MS <= Date.now() };
}

/**
 * Usable Discord access token for a user, or null when Discord is not linked.
 * Signing in with osu! never renews Discord tokens, so expired ones are refreshed here.
 */
export async function getDiscordAccessToken(
  repo: UserRepository, userId: string | number, fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const id = parseUserId(userId);
  if (!id) return null;
  const tokens = readTokens(await repo.findById(id));
  if (!tokens.access) return null;
  if (!tokens.expired || !tokens.refresh) return decryptSecret(tokens.access) || null;

  const running = inFlight.get(id);
  if (running) return running;
  const task = refresh(repo, id, tokens.refresh, fetcher).finally(() => inFlight.delete(id));
  inFlight.set(id, task);
  return task;
}

async function refresh(repo: UserRepository, id: number, storedRefresh: string, fetcher: typeof fetch) {
  try {
    const next = await refreshDiscordTokens(decryptSecret(storedRefresh) ?? '', fetcher);
    await repo.saveDiscordTokens(id, next.stored);
    return next.accessToken;
  } catch (error) {
    // Refresh tokens are single use: another replica may have rotated this one first.
    const latest = readTokens(await repo.findById(id));
    if (latest.access && latest.refresh !== storedRefresh && !latest.expired) return decryptSecret(latest.access) || null;
    throw error;
  }
}
