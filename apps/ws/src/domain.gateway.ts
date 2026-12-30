import { readTournament } from '@osutourney/tournament';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  presenceAvatarSchema,
  presenceSnapshotSchema,
  wsRoomSubscriptionSchema,
  type PresenceAvatar,
} from '@osutourney/contracts';
import { loadWsEnv } from '@osutourney/config';
import { createDb, type Database } from '@osutourney/database';
import { readEditionWithTournament } from '@osutourney/edition';
import {
  createApiKeyRepository,
  extractApiKeyFromRequest,
  extractTokenFromRequest,
  isApiKeyToken,
  readUser,
  resolveApiKeyAuth,
  verifyAccessJwt,
  verifyWsTicket,
  apiKeyAllowsTournament,
  type ApiKeyAuthContext,
  type ApiKeyRepository,
} from '@osutourney/identity';
import type { Server, Socket } from 'socket.io';
import { createProductStore, TeamAccessService } from '@osutourney/product';
import { createRosterStore, StaffPermissionService } from '@osutourney/roster';
import { isHostGuildAdmin, productSources } from '@osutourney/wiring';
import { DiscordGuildService } from '@osutourney/discord-bot';
import { DomainError } from '@osutourney/domain-kit';
import { mayJoin, mayLeave, showsViewers, type RoomAccess, type RoomSubject } from './room-access.js';

const editionRoom = (id: number | string) => `edition:${id}`;
const lobbyRoom = (id: number | string) => `lobby:${id}`;

const env = loadWsEnv();

let dbRead: Database | undefined;
let apiKeys: ApiKeyRepository | undefined;

function wsDb(): Database {
  if (!dbRead) dbRead = createDb(env.DATABASE_READ_URL);
  return dbRead;
}

function wsApiKeys(): ApiKeyRepository {
  if (!apiKeys) {
    const db = wsDb();
    apiKeys = createApiKeyRepository(db, db);
  }
  return apiKeys;
}

/** Only reads the guilds of the signed-in user, with their own token. */
const discordGuilds = new DiscordGuildService('');

/** CORS / allowRequest live on RedisIoAdapter — Nest forbids mismatched allowRequest across gateways. */
@WebSocketGateway()
export class DomainGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly rooms: RoomAccess<ApiKeyAuthContext> = {
    async apiKeyMayJoinEdition(auth, editionId) {
      if (!Number.isInteger(editionId) || editionId <= 0) return false;
      const row = await readEditionWithTournament(wsDb(), editionId, readTournament);
      if (!row || row.guildId !== auth.guildId) return false;
      return apiKeyAllowsTournament(auth, row.edition.tournament_id);
    },
    async userMayFollowTeam(userId, kind, id) {
      const db = { dbRead: wsDb(), dbWrite: wsDb() };
      try {
        const { context, level } = await new TeamAccessService(createProductStore(db), productSources)
          .levelOf({ kind, id }, userId);
        if (level !== 'none') return true;
        if (context.editionId === null) return false;
        const staff = new StaffPermissionService(createRosterStore(db));
        if (await staff.getAcceptedStaff(context.editionId, userId)) return true;
        // The owner and the admins of the server run the edition before they have a staff row.
        const host = await readEditionWithTournament(wsDb(), context.editionId, readTournament);
        if (host?.ownerUserId === userId) return true;
        return Boolean(host?.guildId) && isHostGuildAdmin(db, discordGuilds, userId, host!.guildId!);
      } catch (error) {
        // A room of something that does not exist: nobody follows it.
        if (error instanceof DomainError) return false;
        throw error;
      }
    },
  };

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
      // The web sends a short ticket; the desktop app, its access token.
      const verified = await verifyWsTicket(token).catch(() => verifyAccessJwt(token));
      client.data.userId = verified.userId;
      client.data.guest = false;
      client.data.apiKey = null;
      client.data.presence = await accountPresence(verified.userId);
      // The rooms are only known before leaving them, and who is left in them only after.
      let left: string[] = [];
      client.on('disconnecting', () => {
        left = [...client.rooms].filter(showsViewers);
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

    const subject = subjectOf(client);
    if (!(await mayJoin(this.rooms, subject, room))) return { ok: false, error: 'unauthorized' };
    await client.join(room);
    // Only accounts appear in the viewer list.
    if (subject.kind === 'user' && showsViewers(room)) await this.publishPresence(room);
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

    const subject = subjectOf(client);
    if (!mayLeave(subject)) return { ok: false, error: 'unauthorized' };
    await client.leave(room);
    if (subject.kind === 'user' && showsViewers(room)) await this.publishPresence(room);
    return { ok: true, room };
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
        name: typeof raw.name === 'string' && raw.name ? raw.name : `User ${raw.userId}`,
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

/** What `identify` left on the socket. */
function subjectOf(client: Socket): RoomSubject<ApiKeyAuthContext> {
  const key = client.data.apiKey as ApiKeyAuthContext | null | undefined;
  if (key) return { kind: 'api-key', key };
  if (client.data.userId) return { kind: 'user', userId: Number(client.data.userId) };
  return { kind: client.data.guest ? 'guest' : 'unknown' };
}

async function accountPresence(userId: string | number): Promise<PresenceAvatar> {
  const user = await readUser(wsDb(), Number(userId));
  return { userId: String(userId), name: user?.username || `User ${userId}`, avatarUrl: user?.avatarUrl ?? null };
}
