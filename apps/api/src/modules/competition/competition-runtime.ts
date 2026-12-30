import type { CompetitionRepository } from '@osutourney/competition';
import { ForbiddenException } from '@nestjs/common';
import { createBanchoAffinityStore, enqueueRefereeDispatch } from '@osutourney/bancho-bot';
import { loadApiEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { createRedisConnection } from '@osutourney/queue';
import { createOsuMatchFetcher, getMatchByLobby, readDraftFromResult } from '@osutourney/competition';
import { createQueuePool } from '@osutourney/queue';
import { createLogger } from '@osutourney/observability';

export const osuMatchFetcher = createOsuMatchFetcher(loadApiEnv());

export const banchoEnv = loadApiEnv();

export const banchoQueues = createQueuePool(banchoEnv.REDIS_URL);

export const banchoIrcQueue = banchoQueues.get(QUEUE_NAMES.banchoIrcCommands);

export const banchoDispatchQueue = banchoQueues.get(QUEUE_NAMES.banchoLobbyDispatch);

export const banchoRedis = createRedisConnection(banchoEnv.REDIS_URL);

export const banchoAffinity = createBanchoAffinityStore(banchoRedis);

export const banchoCapacityExceeded = (maxConcurrent: number) => new ForbiddenException({
  message: 'bancho_capacity_exceeded',
  error: 'BANCHO_CAPACITY_EXCEEDED',
  maxConcurrent,
  hint: maxConcurrent <= 1
    ? 'Free Autoreferee allows 1 simultaneous lobby. Donate to raise the limit.'
    : 'Bancho lobby capacity exceeded for this IRC account',
});

export const competitionLog = createLogger('api:competition', banchoEnv.LOG_LEVEL);

export async function dispatchToAutorefereeIfAuto(
  competition: Pick<CompetitionRepository, 'getMatchByLobby'>,
  lobbyId: number,
  action: Record<string, unknown>,
): Promise<{ dispatched: boolean; reason?: string }> {
  const match = await competition.getMatchByLobby(lobbyId);
  const draft = readDraftFromResult(match?.result);
  if (draft?.mode !== 'auto') return { dispatched: false, reason: 'not_auto' };
  try {
    const { workerId } = await enqueueRefereeDispatch(banchoQueues.get, banchoAffinity, lobbyId, action);
    return workerId ? { dispatched: true } : { dispatched: false, reason: 'no_live_referee' };
  } catch (error) {
    // Dashboard DB mutation may already be applied; never silent.
    competitionLog.warn('referee_dispatch.enqueue_failed', {
      lobbyId,
      actionType: typeof action.type === 'string' ? action.type : undefined,
      error: String(error),
    });
    return { dispatched: false, reason: 'enqueue_failed' };
  }
}
