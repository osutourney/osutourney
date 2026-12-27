export type RedisLike = {
  setex(key: string, seconds: number, value: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
};

const keyFor = (jti: string) => `auth:refresh:deny:${jti}`;

export function createRefreshDenylist(redis: RedisLike) {
  return {
    async revoke(jti: string, ttlSeconds: number): Promise<void> {
      if (!jti) return;
      const ttl = Math.max(1, Math.floor(ttlSeconds));
      await redis.setex(keyFor(jti), ttl, '1');
    },
    async isRevoked(jti: string): Promise<boolean> {
      if (!jti) return false;
      return (await redis.get(keyFor(jti))) === '1';
    },
  };
}

export type RefreshDenylist = ReturnType<typeof createRefreshDenylist>;

export function jwtRemainingTtlSeconds(payload: { exp?: number }): number {
  if (typeof payload.exp !== 'number') return 60 * 60 * 24 * 30;
  return Math.max(1, payload.exp - Math.floor(Date.now() / 1000));
}
