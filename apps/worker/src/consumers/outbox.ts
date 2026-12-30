import { relayOutbox } from '@osutourney/audit';
import { QUEUE_NAMES } from '@osutourney/contracts';
import {
  INVITE_EFFECT_TYPES, inviteEffectSchema, outboxEffectSchema, outboxJobSchema, ROSTER_EFFECT_TYPES, type OutboxJob, type RosterEffect,
} from '@osutourney/contracts/outbox';
import { DiscordGuildService, DiscordRoleSync, handleRosterEffect } from '@osutourney/discord-bot';
import { handleInviteEffect } from '@osutourney/notify';
import { createQueue, createWorker } from '@osutourney/queue';
import { createNotifyService, roleSyncSources } from '@osutourney/wiring';
import type { WorkerContext } from '../context.js';

/** How long a change may wait before the worker sees it. */
const RELAY_EVERY_MS = 1000;

/** Moves recorded events to their queue and carries them out. */
export async function startOutbox(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, watch } = context;
  const sync = new DiscordRoleSync(roleSyncSources({ dbRead, dbWrite }), new DiscordGuildService(env.DISCORD_BOT_TOKEN, { retryable: true }));
  const queue = createQueue(QUEUE_NAMES.outboxEffects, env.REDIS_URL);
  const notify = createNotifyService({ dbRead, dbWrite }, createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL));
  const invites = new Set<string>(INVITE_EFFECT_TYPES);
  // One at a time, so two events of a team cannot each create its role.
  const worker = createWorker<OutboxJob>(QUEUE_NAMES.outboxEffects, env.REDIS_URL, async (job) => {
    const effect = outboxEffectSchema.parse(outboxJobSchema.parse(job.data));
    if (invites.has(effect.type)) await handleInviteEffect(notify, inviteEffectSchema.parse(effect), env.FRONTEND_URL);
    else await handleRosterEffect(sync, effect as RosterEffect);
  });
  watch(worker, 'outbox effect failed');

  let relaying = false;
  const relay = async () => {
    if (relaying) return;
    relaying = true;
    try {
      await relayOutbox(dbWrite, [...ROSTER_EFFECT_TYPES, ...INVITE_EFFECT_TYPES], (event) => queue.add(
        event.type, { type: event.type, payload: event.payload },
        // About five minutes of attempts: enough for Discord to come back or lift its rate limit.
        { jobId: `event-${event.id}`, attempts: 7, backoff: { type: 'exponential', delay: 5000 } },
      ));
    } catch (error) {
      logger.warn('outbox relay failed', { error: String(error) });
    } finally {
      relaying = false;
    }
  };
  const timer = setInterval(() => void relay(), RELAY_EVERY_MS);
  // Closed with the workers: no more events are taken while the last job ends.
  watch({ on: () => undefined, close: async () => clearInterval(timer) }, 'outbox relay');
  context.closeLast(queue);
}
