import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  presenceAvatarSchema, presenceSnapshotSchema, wsRoomSubscriptionSchema,
  type PresenceAvatar,
} from '@osutourney/contracts';
import { loadEnv } from '@osutourney/config';
import { createDb, editions, tournaments, type Database } from '@osutourney/database';
import {
  DrizzleApiKeyRepository,
  extractApiKeyFromRequest,
  extractTokenFromRequest,
  isApiKeyToken,
  resolveApiKeyAuth,
  verifyAccessJwt,
  apiKeyAllowsTournament,
  type ApiKeyAuthContext,
  type ApiKeyRepository,
} from '@osutourney/identity';
import { eq } from 'drizzle-orm';
import type { Server, Socket } from 'socket.io';

const editionRoom = (id: number | string) => `edition:${id}`;
const lobbyRoom = (id: number | string) => `lobby:${id}`;

const TRACKED_ROOM = /^(edition|lobby|bracket-node|match|team-workspace|team-sheet|team|user|round|mappool):\d+$/i;

const env = loadEnv();

let dbRead: Database | undefined;
let apiKeys: ApiKeyRepository | undefined;

function wsDb(): Database {
  if (!dbRead) dbRead = createDb(env.DATABASE_READ_URL);
  return dbRead;
}

function wsApiKeys(): ApiKeyRepository {
  if (!apiKeys) {
    const db = wsDb();
    apiKeys = new DrizzleApiKeyRepository(db, db);
  }
  return apiKeys;
}

/** CORS / allowRequest live on RedisIoAdapter — Nest forbids mismatched allowRequest across gateways. */
@WebSocketGateway()
export class DomainGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    client.data.identified = this.identify(client);
    return client.data.identified as Promise<void>;
  }

  /** Who is connecting. Messages wait for it: the first one can arrive while this is running. */
  private async identify(client: Socket): Promise<void> {
    try {
      const headerAuth = client.handshake.headers.authorization;
      const cookie = client.handshake.headers.cookie;
      const apiKeyHeader = client.handshake.headers['x-api-key'];
      const fromAuth = typeof client.handshake.auth?.token === 'string'
        ? client.handshake.auth.token
        : undefined;

      const apiKeyToken = extractApiKeyFromRequest({
        headers: {
          authorization: typeof headerAuth === 'string' ? headerAuth : undefined,
          'x-api-key': typeof apiKeyHeader === 'string' ? apiKeyHeader : undefined,
          cookie: typeof cookie === 'string' ? cookie : undefined,
        },
      }) || (fromAuth && isApiKeyToken(fromAuth) ? fromAuth : undefined);

      if (apiKeyToken) {
        const auth = await resolveApiKeyAuth(wsApiKeys(), apiKeyToken);
        if (!auth) {
          client.emit('error', { code: 'unauthorized' });
          client.disconnect(true);
          return;
        }
        client.data.userId = null;
        client.data.guest = false;
        client.data.apiKey = auth;
        client.data.presence = null;
        return;
      }

      const token = fromAuth || extractTokenFromRequest({
        headers: {
          authorization: typeof headerAuth === 'string' ? headerAuth : undefined,
          cookie: typeof cookie === 'string' ? cookie : undefined,
        },
      });
      // Anonymous/read-only guests may connect for public edition portal live.
      if (!token) {
        client.data.userId = null;
        client.data.guest = true;
        client.data.presence = null;
        client.data.apiKey = null;
        return;
      }
      if (isApiKeyToken(token)) {
        client.emit('error', { code: 'unauthorized' });
        client.disconnect(true);
        return;
      }
      const verified = await verifyAccessJwt(token);
      client.data.userId = verified.userId;
      client.data.guest = false;
      client.data.apiKey = null;
      client.data.presence = defaultPresence(verified.userId);
      // The rooms are only known before leaving them, and who is left in them only after.
      let left: string[] = [];
      client.on('disconnecting', () => {
        left = [...client.rooms].filter((room) => TRACKED_ROOM.test(room));
      });
      client.on('disconnect', () => {
        for (const room of left) void this.publishPresence(room);
      });
    } catch {
      client.emit('error', { code: 'unauthorized' });
      client.disconnect(true);
    }
  }

  @SubscribeMessage('room.subscribe')
  async subscribe(@MessageBody() body: unknown, @ConnectedSocket() client: Socket) {
    await client.data.identified;
    const parsed = wsRoomSubscriptionSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: 'invalid_payload' };
    const room = parsed.data.room ?? (parsed.data.edition_id
      ? editionRoom(parsed.data.edition_id)
      : lobbyRoom(parsed.data.lobby_id!));
    const isEditionRoom = /^edition:\d+$/i.test(room);

    const apiKey = client.data.apiKey as ApiKeyAuthContext | null | undefined;
    if (apiKey) {
      if (!isEditionRoom) return { ok: false, error: 'unauthorized' };
      const editionId = Number(room.split(':')[1]);
      if (!(await this.apiKeyMayJoinEdition(apiKey, editionId))) {
        return { ok: false, error: 'unauthorized' };
      }
      await client.join(room);
      return { ok: true, room };
    }

    // Guests may only join edition rooms (portal live invalidate+refetch).
    if (!client.data.userId) {
      if (!client.data.guest || !isEditionRoom) return { ok: false, error: 'unauthorized' };
      await client.join(room);
      return { ok: true, room };
    }
    const supplied = parsed.data.presence;
    client.data.presence = {
      userId: String(client.data.userId),
      name: supplied?.name?.trim() || defaultPresence(client.data.userId).name,
      avatarUrl: supplied?.avatarUrl ?? null,
    };
    await client.join(room);
    await this.publishPresence(room);
    return { ok: true, room };
  }

  @SubscribeMessage('room.unsubscribe')
  async unsubscribe(@MessageBody() body: unknown, @ConnectedSocket() client: Socket) {
    await client.data.identified;
    const parsed = wsRoomSubscriptionSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: 'invalid_payload' };
    const room = parsed.data.room ?? (parsed.data.edition_id
      ? editionRoom(parsed.data.edition_id)
      : lobbyRoom(parsed.data.lobby_id!));
    const isEditionRoom = /^edition:\d+$/i.test(room);

    const apiKey = client.data.apiKey as ApiKeyAuthContext | null | undefined;
    if (apiKey) {
      if (!isEditionRoom) return { ok: false, error: 'unauthorized' };
      await client.leave(room);
      return { ok: true, room };
    }

    if (!client.data.userId) {
      if (!client.data.guest || !isEditionRoom) return { ok: false, error: 'unauthorized' };
      await client.leave(room);
      return { ok: true, room };
    }
    await client.leave(room);
    await this.publishPresence(room);
    return { ok: true, room };
  }

  private async apiKeyMayJoinEdition(auth: ApiKeyAuthContext, editionId: number): Promise<boolean> {
    if (!Number.isInteger(editionId) || editionId <= 0) return false;
    const [row] = await wsDb().select({
      tournamentId: editions.tournament_id,
      guildId: tournaments.guild_id,
    }).from(editions)
      .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(editions.id, editionId))
      .limit(1);
    if (!row || row.guildId !== auth.guildId) return false;
    return apiKeyAllowsTournament(auth, row.tournamentId);
  }

  /** Rebuild the viewer list through the Redis adapter so every WS replica agrees. */
  private async publishPresence(room: string) {
    if (!this.server) return;
    const sockets = await this.server.in(room).fetchSockets();
    const seen = new Set<string>();
    const users: PresenceAvatar[] = [];
    for (const socket of sockets) {
      const raw = socket.data?.presence as PresenceAvatar | undefined;
      if (!raw?.userId || seen.has(raw.userId)) continue;
      seen.add(raw.userId);
      users.push(presenceAvatarSchema.parse({
        userId: String(raw.userId),
        name: typeof raw.name === 'string' && raw.name ? raw.name : defaultPresence(raw.userId).name,
        avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null,
        socketId: socket.id,
      }));
    }
    this.server.to(room).emit('presence:snapshot', presenceSnapshotSchema.parse({ room, users }));
  }

  emitEdition(editionId: string, event: string, payload: unknown) {
    this.server.to(editionRoom(editionId)).emit(event, payload);
  }

  emitLobby(lobbyId: string, event: string, payload: unknown) {
    this.server.to(lobbyRoom(lobbyId)).emit(event, payload);
  }

  emitRoom(room: string, event: string, payload: unknown) {
    this.server.to(room).emit(event, payload);
  }
}

function defaultPresence(userId: string | number): PresenceAvatar {
  const name = `User ${userId}`;
  return { userId: String(userId), name, avatarUrl: null };
}
