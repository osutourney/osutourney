import { REALTIME_CHANNEL } from '@osutourney/contracts/messaging';
import { Redis } from 'ioredis';

export { REALTIME_CHANNEL };
export type RealtimeEnvelope = { room: string; event: string; data: unknown };
let publisher: Redis | undefined;
let publisherUrl: string | undefined;
let publisherDown = false;
let warnedUnconfigured = false;

/** Longest a write waits for Redis to take what it publishes. */
const PUBLISH_TIMEOUT_MS = 1_000;

/** Each process that writes calls this once at boot; without it nothing is published. */
export function configureRealtime(redisUrl: string): void {
  if (redisUrl === publisherUrl) return;
  publisher?.disconnect();
  publisher = undefined;
  publisherDown = false;
  publisherUrl = redisUrl;
}

/**
 * Redis counter bumped on every realtime fan-out to `edition:{id}` (every audit entry and
 * domain event of the edition). Read caches put it in their keys, so any change to an
 * edition invalidates them without listing what changed.
 */
export function editionGenerationKey(editionId: number | string): string {
  return `ot:edition-gen:${editionId}`;
}

/** Same counter for what a tournament page shows, bumped by `invalidateTournamentReads`. */
export function tournamentGenerationKey(tournamentId: number | string): string {
  return `ot:tournament-gen:${tournamentId}`;
}

function getPublisher(): Redis | undefined {
  if (!publisherUrl) {
    if (!warnedUnconfigured) console.warn('Realtime is not configured: call configureRealtime at boot');
    warnedUnconfigured = true;
    return undefined;
  }
  if (!publisher) {
    const redis = new Redis(publisherUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: PUBLISH_TIMEOUT_MS,
      commandTimeout: PUBLISH_TIMEOUT_MS,
    });
    // An instance that `configureRealtime` replaced must not report for the current one.
    redis.on('error', () => undefined);
    redis.on('close', () => { if (publisher === redis) publisherDown = true; });
    redis.on('ready', () => { if (publisher === redis) publisherDown = false; });
    publisher = redis;
  }
  return publisher;
}

/**
 * Sends one command and waits for it, except while Redis is known to be down: then the command
 * stays queued for a quick reconnect and the write that published it goes on. A failure is
 * only logged, and no command waits longer than `PUBLISH_TIMEOUT_MS`.
 */
async function send(command: (redis: Redis) => Promise<unknown>, failure: string): Promise<void> {
  const redis = getPublisher();
  if (!redis) return;
  const sent = command(redis).then(
    () => undefined,
    (error: unknown) => console.warn(failure, error),
  );
  if (!publisherDown) await sent;
}

async function bumpGenerations(keys: string[]): Promise<void> {
  await send((redis) => Promise.all(keys.map((key) => redis.incr(key))), 'Read cache generation bump failed');
}

/**
 * A tournament's settings (language, time zone, brand) show on its page and on every one of its
 * editions. Edition caches key on this counter too: tournaments change rarely.
 */
export const TOURNAMENTS_GENERATION_KEY = 'ot:tournaments-gen';

export function invalidateTournamentReads(tournamentId: number): Promise<void> {
  return bumpGenerations([tournamentGenerationKey(tournamentId), TOURNAMENTS_GENERATION_KEY]);
}

export async function publishRealtime(envelope: RealtimeEnvelope): Promise<void> {
  await send((redis) => redis.publish(REALTIME_CHANNEL, JSON.stringify(envelope)), 'Realtime publish failed');
}

/** Job counters the screenings page draws from the event itself. */
const PROGRESS_FIELDS = ['job_run_id', 'status', 'total', 'done', 'approved', 'skipped', 'failed'] as const;

/**
 * What a room receives: which entity changed, never its row. Guests may join the rooms of what
 * the site shows live, while rows hold staff notes, appeals, unrevealed maps…
 * Clients refetch through the API, which checks who is asking.
 */
export function realtimePayload(
  event: string,
  entityType: string,
  entityId: string | null | undefined,
  data: unknown,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { entity_type: entityType, entity_id: entityId ?? null };
  if (event.startsWith('screening.auto_approve.')) {
    const progress = asObject(data);
    for (const field of PROGRESS_FIELDS) if (field in progress) payload[field] = progress[field];
  }
  return payload;
}

/** Publish to the primary room and also to `edition:{id}` when available. */
export async function publishRealtimeFanout(input: {
  room: string | undefined;
  event: string;
  data: Record<string, unknown>;
  editionId?: unknown;
}): Promise<void> {
  const rooms = new Set<string>();
  if (input.room) rooms.add(input.room);
  const { editionId } = input;
  if (typeof editionId === 'number' && Number.isInteger(editionId)) {
    rooms.add(`edition:${editionId}`);
  } else if (typeof editionId === 'string' && /^\d+$/.test(editionId)) {
    rooms.add(`edition:${editionId}`);
  }
  for (const room of rooms) {
    if (room.startsWith('edition:')) await bumpGenerations([editionGenerationKey(room.slice('edition:'.length))]);
    await publishRealtime({ room, event: input.event, data: input.data });
  }
}

export function realtimeRoom(
  metadata: Record<string, unknown> | undefined,
  data: unknown,
  entityType: string,
  entityId: string | null | undefined,
): string | undefined {
  const payload = data !== null && typeof data === 'object' ? data as Record<string, unknown> : {};
  if (typeof metadata?.room === 'string') return metadata.room;
  const editionId = metadata?.edition_id ?? payload.edition_id;
  if (typeof editionId === 'number' && Number.isInteger(editionId)) return `edition:${editionId}`;
  if (typeof editionId === 'string' && editionId.length > 0) return `edition:${editionId}`;
  const lobbyId = payload.lobby_id ?? (entityType === 'lobby' ? entityId : undefined);
  if (typeof lobbyId === 'number' && Number.isInteger(lobbyId)) return `lobby:${lobbyId}`;
  if (typeof lobbyId === 'string' && lobbyId.length > 0) return `lobby:${lobbyId}`;
  const roomTypes: Record<string, string> = {
    team: 'team',
    match: 'match',
    round: 'round',
    mappool: 'mappool',
    team_sheet: 'team-sheet',
    team_workspace: 'team-workspace',
    bracket_node: 'bracket-node',
  };
  if (entityId && roomTypes[entityType]) {
    return `${roomTypes[entityType]}:${entityId}`;
  }
  return undefined;
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
