/**
 * One IRC connection per `edition:<id>` account, owned by exactly one Bancho worker.
 * Workers keep match FSMs; this broker only owns sockets, leases and idle lifetime.
 */
import { editionRepository } from './edition-repository.js';
import { createBanchoIrcClient, type BanchoIrcClient } from '@osutourney/autoreferee';
import type { BanchoAffinityStore } from '@osutourney/bancho-bot';
import {
  accountKeyForEdition,
  editionIdForAccountKey,
  readStoredIrcConfig,
  resolveIrcCredentials,
} from '@osutourney/edition';
import { loadBanchoEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import type { IrcSessionStats } from '@osutourney/contracts/bancho-irc';

const log = createLogger('bancho:irc-broker');
const HEARTBEAT_MS = 15_000;
/** How long a connection opened ahead of a match waits for it past its warmup. */
const RESERVATION_GRACE_MS = 30 * 60_000;
/** V1 has one free mode; plan/entitlement rows never change IRC capacity. */
const FREE_MODE_LOBBIES = loadBanchoEnv().BANCHO_MAX_CONCURRENT_LOBBIES;

type Session = {
  client: BanchoIrcClient;
  refs: Set<number>;
  reservations: Map<number, ReturnType<typeof setTimeout>>;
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
  /** Another worker holds the account now. */
  onLeaseLost?: (accountKey: string) => Promise<void>;
}): IrcSessionBroker {
  const sessions = new Map<string, Session>();
  /** Two lobbies of the same account asking at once share the connection being opened. */
  const opening = new Map<string, Promise<Session>>();
  const editionRepo = editionRepository(input.dbRead, input.dbRead);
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
    }).catch(async (error: unknown) => {
      await input.affinity.releaseIrcAccount(accountKey, input.workerId);
      throw error;
    });
    const session: Session = {
      client,
      refs: new Set(),
      reservations: new Map(),
      ownerWorkerId: input.workerId,
      lastConnectAt: new Date().toISOString(),
    };
    sessions.set(accountKey, session);
    log.info('session.opened', { accountKey, workerId: input.workerId });
    return session;
  }

  function openOnce(accountKey: string, credentials: Awaited<ReturnType<typeof credentialsFor>>) {
    const pending = opening.get(accountKey)
      ?? open(accountKey, credentials).finally(() => opening.delete(accountKey));
    opening.set(accountKey, pending);
    return pending;
  }

  function keepOpen(session: Session) {
    clearTimeout(session.idleTimer);
    session.idleTimer = undefined;
    session.idleUntil = undefined;
  }

  function dropReservation(session: Session, lobbyId: number) {
    clearTimeout(session.reservations.get(lobbyId));
    session.reservations.delete(lobbyId);
  }

  async function release(accountKey: string, lobbyId: number) {
    const session = sessions.get(accountKey);
    if (!session) return;
    session.refs.delete(lobbyId);
    dropReservation(session, lobbyId);
    const credentials = await credentialsFor(accountKey).catch(() => undefined);
    if (session.refs.size === 0 && session.reservations.size === 0) {
      scheduleIdleClose(accountKey, session, credentials?.idleCloseMinutes ?? 3);
    }
  }

  function scheduleIdleClose(accountKey: string, session: Session, idleCloseMinutes: number) {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleUntil = new Date(Date.now() + idleCloseMinutes * 60_000).toISOString();
    session.idleTimer = setTimeout(() => {
      session.idleTimer = undefined;
      const current = sessions.get(accountKey);
      if (current !== session || session.refs.size > 0 || session.reservations.size > 0) return;
      // Out of the map first: nobody may be handed a connection that is closing.
      sessions.delete(accountKey);
      void session.client.disconnect()
        .then(() => input.affinity.releaseIrcAccount(accountKey, input.workerId))
        .then(() => log.info('session.idle_closed', { accountKey }))
        .catch((error) => log.warn('session.close_failed', { accountKey, error: String(error) }));
    }, idleCloseMinutes * 60_000);
  }

  const heartbeat = setInterval(() => {
    if (closed) return;
    for (const [accountKey, session] of sessions) {
      void input.affinity.heartbeatIrcAccount(accountKey, session.ownerWorkerId)
        // The lease expires if Redis was away for a while: take it back when nobody else did.
        .then(async (ok) => ok || input.affinity.claimIrcAccount(accountKey, session.ownerWorkerId))
        .then(async (ok) => {
          if (ok || sessions.get(accountKey) !== session) return;
          log.warn('session.lease_lost', { accountKey, workerId: session.ownerWorkerId });
          sessions.delete(accountKey);
          await input.onLeaseLost?.(accountKey);
          await session.client.disconnect();
        })
        .catch((error) => log.warn('session.heartbeat_failed', { accountKey, error: String(error) }));
    }
  }, HEARTBEAT_MS);

  return {
    async ensure(accountKey, lobbyId, warmupMinutes) {
      if (closed) throw new Error('broker_closed');
      const credentials = await credentialsFor(accountKey);
      // A dropped connection comes back by itself, and live matches keep using that same client.
      const current = sessions.get(accountKey);
      const session = current && !current.client.closed ? current : await openOnce(accountKey, credentials);
      keepOpen(session);
      if (warmupMinutes === undefined || warmupMinutes <= 0) session.refs.add(lobbyId);
      else {
        dropReservation(session, lobbyId);
        session.reservations.set(lobbyId, setTimeout(() => {
          void release(accountKey, lobbyId);
        }, warmupMinutes * 60_000 + RESERVATION_GRACE_MS));
      }
      return session.client;
    },

    async activate(accountKey, lobbyId) {
      const session = sessions.get(accountKey);
      if (!session) return;
      dropReservation(session, lobbyId);
      session.refs.add(lobbyId);
      keepOpen(session);
    },

    release,

    async test(accountKey) {
      const session = sessions.get(accountKey);
      if (session?.client.connected) return { ok: true, mode: 'reused' };
      try {
        const credentials = await credentialsFor(accountKey);
        const probe = await createBanchoIrcClient({
          username: credentials.username,
          password: credentials.password,
          host: credentials.host,
          port: credentials.port,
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
        clearTimeout(session.idleTimer);
        for (const lobbyId of [...session.reservations.keys()]) dropReservation(session, lobbyId);
        await session.client.disconnect().catch(() => undefined);
        await input.affinity.releaseIrcAccount(accountKey, input.workerId);
      }
      sessions.clear();
    },
  };
}

;
