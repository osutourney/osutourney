/**
 * One IRC connection per `edition:<id>` account, owned by exactly one Bancho worker.
 * Workers keep match FSMs; this broker only owns sockets, leases and idle lifetime.
 */
import { createBanchoIrcClient, type BanchoIrcClient } from '@osutourney/autoreferee';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import {
  accountKeyForEdition,
  DrizzleEditionRepository,
  editionIdForAccountKey,
  readStoredIrcConfig,
  resolveIrcCredentials,
} from '@osutourney/edition';
import { loadEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import type { IrcSessionStats } from '@osutourney/contracts';

const log = createLogger('bancho:irc-broker');
const HEARTBEAT_MS = 15_000;
/** V1 has one free mode; plan/entitlement rows never change IRC capacity. */
const FREE_MODE_LOBBIES = loadEnv().BANCHO_MAX_CONCURRENT_LOBBIES;

type Session = {
  client: BanchoIrcClient;
  refs: Set<number>;
  reservations: Set<number>;
  ownerWorkerId: string;
  idleTimer?: ReturnType<typeof setTimeout>;
  idleUntil?: string;
  lastConnectAt: string;
};

export type IrcSessionBroker = {
  /** Ensure a live session and hold a reference for this lobby. */
  ensure(accountKey: string, lobbyId: number, warmupMinutes?: number): Promise<BanchoIrcClient>;
  /** Promote a warmup reservation to an active match reference. */
  activate(accountKey: string, lobbyId: number): Promise<void>;
  /** Drop one lobby reference; the session closes after its idle grace period. */
  release(accountKey: string, lobbyId: number): Promise<void>;
  /** Validate credentials without keeping a session open. */
  test(accountKey: string): Promise<{ ok: true; mode: 'connected' | 'reused' } | { ok: false; error: string }>;
  stats(): IrcSessionStats[];
  capacity(accountKey: string): Promise<{ used: number; limit: number; plan: string }>;
  close(): Promise<void>;
};

export function createIrcSessionBroker(input: {
  dbRead: Database;
  affinity: BanchoAffinityStore;
  workerId: string;
  fallbackUsername?: string;
  fallbackPassword?: string;
  fake?: boolean;
}): IrcSessionBroker {
  const sessions = new Map<string, Session>();
  const editionRepo = new DrizzleEditionRepository(input.dbRead, input.dbRead);
  let closed = false;

  async function credentialsFor(accountKey: string) {
    const editionId = editionIdForAccountKey(accountKey);
    if (!editionId) throw new Error('invalid_irc_account_key');
    const row = await editionRepo.get(editionId);
    const config = readStoredIrcConfig(
      editionId,
      (row?.edition?.settings ?? {}) as Record<string, unknown>,
    );
    // Credentials may exist without the deprecated edition-wide `enabled` flag.
    if (config?.username && config.passwordEncrypted) {
      return {
        ...resolveIrcCredentials(config),
        host: config.host,
        port: config.port,
        warmupMinutes: config.warmupMinutes,
        idleCloseMinutes: config.idleCloseMinutes,
      };
    }
    if (input.fallbackUsername && input.fallbackPassword) {
      return {
        username: input.fallbackUsername,
        password: input.fallbackPassword,
        host: undefined as string | undefined,
        port: undefined as number | undefined,
        warmupMinutes: 8,
        idleCloseMinutes: 3,
      };
    }
    throw new Error('irc_not_configured_for_edition');
  }

  async function open(accountKey: string, credentials: Awaited<ReturnType<typeof credentialsFor>>) {
    const claimed = await input.affinity.claimIrcAccount(accountKey, input.workerId);
    if (!claimed && await input.affinity.getIrcAccountOwner(accountKey) !== input.workerId) {
      throw new Error('irc_account_owned_elsewhere');
    }
    const client = await createBanchoIrcClient({
      username: credentials.username,
      password: credentials.password,
      host: credentials.host,
      port: credentials.port,
      fake: input.fake,
    });
    const session: Session = {
      client,
      refs: new Set(),
      reservations: new Set(),
      ownerWorkerId: input.workerId,
      lastConnectAt: new Date().toISOString(),
    };
    sessions.set(accountKey, session);
    log.info('session.opened', { accountKey, workerId: input.workerId });
    return session;
  }

  function scheduleIdleClose(accountKey: string, session: Session, idleCloseMinutes: number) {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleUntil = new Date(Date.now() + idleCloseMinutes * 60_000).toISOString();
    session.idleTimer = setTimeout(() => {
      session.idleTimer = undefined;
      const current = sessions.get(accountKey);
      if (current !== session || session.refs.size > 0 || session.reservations.size > 0) return;
      void session.client.disconnect()
        .catch((error) => log.warn('session.close_failed', { accountKey, error: String(error) }))
        .finally(() => {
          if (sessions.get(accountKey) === session) sessions.delete(accountKey);
          void input.affinity.releaseIrcAccount(accountKey, input.workerId);
          log.info('session.idle_closed', { accountKey });
        });
    }, idleCloseMinutes * 60_000);
  }

  const heartbeat = setInterval(() => {
    if (closed) return;
    for (const [accountKey, session] of sessions) {
      void input.affinity.heartbeatIrcAccount(accountKey, session.ownerWorkerId)
        .then((ok) => {
          if (!ok) log.warn('session.lease_lost', { accountKey, workerId: session.ownerWorkerId });
        });
    }
  }, HEARTBEAT_MS);

  return {
    async ensure(accountKey, lobbyId, warmupMinutes) {
      if (closed) throw new Error('broker_closed');
      const credentials = await credentialsFor(accountKey);
      let session = sessions.get(accountKey);
      if (!session || !session.client.connected) {
        if (session) await session.client.disconnect().catch(() => undefined);
        session = await open(accountKey, credentials);
      }
      if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = undefined;
        session.idleUntil = undefined;
      }
      if (warmupMinutes === undefined || warmupMinutes <= 0) session.refs.add(lobbyId);
      else session.reservations.add(lobbyId);
      void credentials.idleCloseMinutes;
      return session.client;
    },

    async activate(accountKey, lobbyId) {
      const session = sessions.get(accountKey);
      if (!session) return;
      session.reservations.delete(lobbyId);
      session.refs.add(lobbyId);
      if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = undefined;
        session.idleUntil = undefined;
      }
    },

    async release(accountKey, lobbyId) {
      const session = sessions.get(accountKey);
      if (!session) return;
      session.refs.delete(lobbyId);
      session.reservations.delete(lobbyId);
      const credentials = await credentialsFor(accountKey).catch(() => undefined);
      if (session.refs.size === 0 && session.reservations.size === 0) {
        scheduleIdleClose(accountKey, session, credentials?.idleCloseMinutes ?? 3);
      }
    },

    async test(accountKey) {
      const session = sessions.get(accountKey);
      if (session?.client.connected) return { ok: true, mode: 'reused' };
      try {
        const credentials = await credentialsFor(accountKey);
        const probe = await createBanchoIrcClient({
          username: credentials.username,
          password: credentials.password,
          fake: input.fake,
        });
        await probe.disconnect();
        return { ok: true, mode: 'connected' };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    },

    stats() {
      return [...sessions.entries()].map(([accountKey, session]) => ({
        accountKey,
        connected: session.client.connected,
        refs: session.refs.size,
        reservations: session.reservations.size,
        channels: 0,
        ownerWorkerId: session.ownerWorkerId,
        ...(session.idleUntil ? { idleUntil: session.idleUntil } : {}),
      }));
    },

    async capacity(accountKey) {
      const editionId = editionIdForAccountKey(accountKey);
      if (!editionId) return { used: 0, limit: 0, plan: 'none' };
      const used = await input.affinity.activeLobbyCount(accountKey);
      return { used, limit: FREE_MODE_LOBBIES, plan: 'free' };
    },

    async close() {
      closed = true;
      clearInterval(heartbeat);
      for (const [accountKey, session] of sessions) {
        if (session.idleTimer) clearTimeout(session.idleTimer);
        await session.client.disconnect().catch(() => undefined);
        await input.affinity.releaseIrcAccount(accountKey, input.workerId);
      }
      sessions.clear();
    },
  };
}

export { accountKeyForEdition };
