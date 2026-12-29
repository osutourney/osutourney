/**
 * Minimal Discord Gateway presence so the bot shows as online.
 * Only one process should hold the connection (Redis NX lock).
 */

type Logger = {
  info: (message: string, meta?: Record<string, unknown>) => void
  warn: (message: string, meta?: Record<string, unknown>) => void
  error: (message: string, meta?: Record<string, unknown>) => void
}

type RedisLike = {
  set(key: string, value: string, mode: 'EX', ttl: number, flag: 'NX'): Promise<string | null>
  eval(script: string, keys: number, ...args: (string | number)[]): Promise<unknown>
}

// Only the holder may renew or release it.
const RENEW = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('expire', KEYS[1], ARGV[2]) end return 0`
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0`

const LOCK_KEY = 'osutourney:discord:presence:lock'
const LOCK_TTL_SEC = 30
const INTENTS_NONE = 0

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function holdLock(redis: RedisLike, owner: string, signal: AbortSignal): Promise<boolean> {
  const acquired = await redis.set(LOCK_KEY, owner, 'EX', LOCK_TTL_SEC, 'NX')
  if (acquired !== 'OK') return false
  const renew = async () => {
    while (!signal.aborted) {
      await sleep(10_000)
      if (signal.aborted) break
      try {
        await redis.eval(RENEW, 1, LOCK_KEY, owner, LOCK_TTL_SEC)
      } catch {
        break
      }
    }
  }
  void renew()
  return true
}

/**
 * Connects to Discord Gateway with no intents and keeps a green online presence.
 * Returns a stop function. Safe to call when token is empty (no-op).
 */
export async function startDiscordPresence(options: {
  token: string
  redis: RedisLike
  logger?: Logger
  ownerId?: string
}): Promise<() => Promise<void>> {
  const { token, redis, logger } = options
  if (!token.trim()) {
    logger?.warn('discord.presence.skip', { reason: 'missing_token' })
    return async () => undefined
  }

  const owner = options.ownerId ?? `pid-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  const abort = new AbortController()
  let socket: WebSocket | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let sequence: number | null = null
  let sessionId: string | null = null
  let resumeGatewayUrl: string | null = null

  const stopHeartbeat = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }
  }

  const release = async () => {
    abort.abort()
    stopHeartbeat()
    try {
      socket?.close()
    } catch {
      /* ignore */
    }
    socket = null
    try {
      await redis.eval(RELEASE, 1, LOCK_KEY, owner)
    } catch {
      /* ignore */
    }
  }

  const identify = () => {
    socket?.send(
      JSON.stringify({
        op: 2,
        d: {
          token,
          intents: INTENTS_NONE,
          properties: { os: 'linux', browser: 'osutourney', device: 'osutourney' },
          presence: { status: 'online', since: null, activities: [], afk: false },
        },
      }),
    )
  }

  const resume = () => {
    if (!sessionId || sequence == null || !resumeGatewayUrl) {
      identify()
      return
    }
    socket?.send(
      JSON.stringify({
        op: 6,
        d: { token, session_id: sessionId, seq: sequence },
      }),
    )
  }

  const connect = async (url: string) => {
    stopHeartbeat()
    socket = new WebSocket(url)
    socket.addEventListener('message', (event) => {
      let payload: { op?: number; t?: string; s?: number | null; d?: Record<string, unknown> }
      try {
        payload = JSON.parse(String(event.data)) as typeof payload
      } catch {
        return
      }
      if (typeof payload.s === 'number') sequence = payload.s
      if (payload.op === 10) {
        const interval = Number(payload.d?.heartbeat_interval ?? 41250)
        stopHeartbeat()
        heartbeatTimer = setInterval(() => {
          socket?.send(JSON.stringify({ op: 1, d: sequence }))
        }, interval)
        if (sessionId) resume()
        else identify()
        return
      }
      if (payload.op === 7) {
        try {
          socket?.close()
        } catch {
          /* ignore */
        }
        return
      }
      if (payload.op === 9) {
        sessionId = null
        sequence = null
        identify()
        return
      }
      if (payload.t === 'READY' && payload.d) {
        sessionId = typeof payload.d.session_id === 'string' ? payload.d.session_id : null
        resumeGatewayUrl =
          typeof payload.d.resume_gateway_url === 'string' ? payload.d.resume_gateway_url : null
        logger?.info('discord.presence.ready', { sessionId: Boolean(sessionId) })
      }
    })
    socket.addEventListener('close', () => {
      stopHeartbeat()
      if (!abort.signal.aborted) {
        logger?.warn('discord.presence.closed', { willRetry: true })
      }
    })
    socket.addEventListener('error', () => {
      logger?.warn('discord.presence.socket_error')
    })
  }

  const loop = async () => {
    while (!abort.signal.aborted) {
      // One renewal per acquisition: it ends with it, not with the process.
      const held = new AbortController()
      const gotLock = await holdLock(redis, owner, AbortSignal.any([abort.signal, held.signal]))
      if (!gotLock) {
        await sleep(15_000)
        continue
      }
      logger?.info('discord.presence.lock_acquired')
      try {
        const gateway = await fetch('https://discord.com/api/v10/gateway/bot', {
          headers: { Authorization: `Bot ${token}` },
        })
        if (!gateway.ok) {
          logger?.error('discord.presence.gateway_lookup_failed', { status: gateway.status })
          await sleep(30_000)
          continue
        }
        const body = (await gateway.json()) as { url?: string }
        const base = body.url || 'wss://gateway.discord.gg'
        const url = `${resumeGatewayUrl || base}/?v=10&encoding=json`
        await connect(url)
        while (!abort.signal.aborted && socket && socket.readyState <= WebSocket.OPEN) {
          await sleep(5_000)
          if (socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) break
        }
      } catch (error) {
        logger?.error('discord.presence.loop_error', {
          error: error instanceof Error ? error.message : String(error),
        })
      } finally {
        held.abort()
        stopHeartbeat()
        try {
          socket?.close()
        } catch {
          /* ignore */
        }
        socket = null
        try {
          await redis.eval(RELEASE, 1, LOCK_KEY, owner)
        } catch {
          /* ignore */
        }
      }
      if (!abort.signal.aborted) await sleep(5_000)
    }
  }

  void loop()
  return release
}
