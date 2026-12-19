import type { RedisConnection } from '@osutourney/queue';

const KEY_PREFIX = 'ot:desktop-code:';
const TTL_SECONDS = 60;

/**
 * One-shot codes that hand a Discord login to the desktop referee app.
 * Stored in Redis so any api replica can redeem a code issued by another.
 */
export function createDesktopCodeStore(redis: RedisConnection) {
  return {
    async issue(userId: number): Promise<string> {
      const code = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
      await redis.set(`${KEY_PREFIX}${code}`, String(userId), 'EX', TTL_SECONDS);
      return code;
    },
    /** Returns the user id once; the code is deleted atomically on read. */
    async consume(code: string): Promise<number | null> {
      const value = await redis.getdel(`${KEY_PREFIX}${code}`);
      if (!value) return null;
      const userId = Number(value);
      return Number.isInteger(userId) ? userId : null;
    },
  };
}

export type DesktopCodeStore = ReturnType<typeof createDesktopCodeStore>;
