import { randomUUID } from 'node:crypto';
import type { BanchoInvitePort } from '@osutourney/competition';
import { QUEUE_NAMES, banchoLobbyQueueName } from '@osutourney/contracts';
import { type BanchoIrcCommand, type BanchoLobbyCommand } from '@osutourney/contracts/competition';
import type { Queue } from 'bullmq';
import type { BanchoAffinityStore } from './affinity.js';

export async function enqueueIrcCommand(
  queue: Queue,
  command: Omit<BanchoIrcCommand, 'event_id'> & { event_id?: string },
) {
  const event_id = command.event_id ?? randomUUID();
  const job: BanchoIrcCommand = { ...command, event_id, payload: command.payload ?? {} };
  await queue.add(QUEUE_NAMES.banchoIrcCommands, job, { jobId: event_id });
  return job;
}

function buildLobbyJob(
  lobbyId: number,
  command: Omit<BanchoLobbyCommand, 'event_id' | 'lobby_id'> & {
    event_id?: string;
    payload?: Record<string, unknown>;
  },
): BanchoLobbyCommand {
  return {
    event_id: command.event_id ?? randomUUID(),
    type: command.type,
    lobby_id: lobbyId,
    ...(command.accountKey ? { accountKey: command.accountKey } : {}),
    payload: command.payload ?? {},
  };
}

/** Resolve affinity and enqueue onto that worker's lobby queue; else dispatch. */
export async function enqueueToLobbyOwner(
  createQueue: (queueName: string) => Queue,
  affinity: BanchoAffinityStore,
  input: {
    lobbyId: number;
    accountId: string;
    maxConcurrent: number;
    preferredWorkerId?: string;
    command: Omit<BanchoLobbyCommand, 'event_id' | 'lobby_id'> & {
      event_id?: string;
      payload?: Record<string, unknown>;
    };
  },
) {
  const job = buildLobbyJob(input.lobbyId, input.command);
  try {
    const assigned = await affinity.assignLobby({
      lobbyId: input.lobbyId,
      accountId: input.accountId,
      maxConcurrent: input.maxConcurrent,
      preferredWorkerId: input.preferredWorkerId,
      accountKey: input.command.accountKey,
    });
    const queue = createQueue(assigned.queueName);
    await queue.add(assigned.queueName, job, { jobId: job.event_id });
    return { ...assigned, job, dispatched: false as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === 'bancho_no_workers') {
      const dispatch = createQueue(QUEUE_NAMES.banchoLobbyDispatch);
      await dispatch.add(QUEUE_NAMES.banchoLobbyDispatch, job, { jobId: job.event_id });
      return { workerId: null, queueName: QUEUE_NAMES.banchoLobbyDispatch, job, dispatched: true as const };
    }
    throw error;
  }
}

export function createQueuedBanchoInvitePort(
  ircQueue: Queue,
  lobbyId: number,
): BanchoInvitePort {
  return {
    async invitePlayer(lobbyExternalId, osuId) {
      const job = await enqueueIrcCommand(ircQueue, {
        type: 'invite_player',
        lobby_id: lobbyId,
        payload: { externalId: lobbyExternalId, osuId },
      });
      return { invited: true, stub: false, detail: 'queued_irc', event_id: job.event_id };
    },
  };
}

export async function enqueueBanchoAddref(
  ircQueue: Queue,
  lobbyId: number,
  input: { externalId: string; osuId?: string; username?: string },
) {
  return enqueueIrcCommand(ircQueue, {
    type: 'addref',
    lobby_id: lobbyId,
    payload: {
      externalId: input.externalId,
      osuId: input.osuId,
      username: input.username,
    },
  });
}

/**
 * Sends a command to the worker that referees the lobby right now. Without one there is nobody
 * to obey it, and it must not take one of the lobbies of the account.
 */
export async function enqueueToLiveReferee(
  createQueue: (queueName: string) => Queue,
  affinity: BanchoAffinityStore,
  lobbyId: number,
  command: Parameters<typeof buildLobbyJob>[1],
): Promise<{ workerId: string | null }> {
  const workerId = await affinity.getAffinity(lobbyId);
  if (!workerId) return { workerId: null };
  const job = buildLobbyJob(lobbyId, command);
  const queueName = banchoLobbyQueueName(workerId);
  await createQueue(queueName).add(queueName, job, { jobId: job.event_id });
  return { workerId };
}

/** Dashboard → live MatchReferee.dispatch (auto mode). */
export function enqueueRefereeDispatch(
  createQueue: (queueName: string) => Queue,
  affinity: BanchoAffinityStore,
  lobbyId: number,
  action: Record<string, unknown>,
) {
  return enqueueToLiveReferee(createQueue, affinity, lobbyId, { type: 'referee_dispatch', payload: { action } });
}

export { banchoLobbyQueueName };
