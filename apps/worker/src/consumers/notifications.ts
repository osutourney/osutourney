import { QUEUE_NAMES } from '@osutourney/contracts';
import { notificationJobSchema, type NotificationJob } from '@osutourney/contracts/platform-features';
import { createNotificationStore, deliverDiscord } from '@osutourney/notify';
import { createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Delivers Discord notifications. */
export async function startNotifications(context: WorkerContext) {
  const { env, dbRead, dbWrite, watch } = context;
  const notificationWorker = createWorker<NotificationJob>(
    QUEUE_NAMES.notifyDeliver,
    env.REDIS_URL,
    async (job) => {
      const parsed = notificationJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid notification job payload');
      await deliverDiscord(createNotificationStore({ dbRead, dbWrite }), parsed.data, env.DISCORD_BOT_TOKEN);
    },
    // A survey or a followed match queues hundreds at once; opening DMs that fast gets a bot flagged.
    { max: 5, duration: 1000 },
  );
  watch(notificationWorker, 'notification delivery failed');
}
