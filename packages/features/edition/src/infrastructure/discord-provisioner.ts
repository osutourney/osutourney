import type { DiscordProvisioner } from '../domain/discord-provisioner.js';

const TIMEOUT_MS = 10_000;
const ATTEMPTS = 3;
/** Someone is waiting on the request: a longer limit is reported instead. */
const MAX_WAIT_S = 10;

export function createDiscordProvisioner(token: string): DiscordProvisioner {
  return async (method, path, body) => {
    try {
      for (let attempt = 1; ; attempt += 1) {
        const response = await fetch(`https://discord.com/api/v10${path}`, {
          method,
          headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.ok) return { ok: true, data: await response.json() as unknown };
        const wait = Number(response.headers.get('retry-after') ?? 1);
        // A 429 was not carried out, so asking again cannot create a second one.
        if (response.status === 429 && attempt < ATTEMPTS && wait <= MAX_WAIT_S) {
          await new Promise((resolve) => setTimeout(resolve, wait * 1000));
          continue;
        }
        const detail = await response.text().catch(() => '');
        return { ok: false, error: `${response.status}${detail ? `:${detail.slice(0, 120)}` : ''}` };
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}
