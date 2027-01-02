/** What the bot posts without being asked: match cards and news, and the weekly digest. */
import { sendWeeklyDigests, createCommunityStore } from '@osutourney/community';
import { sweepMatchPosts } from '@osutourney/competition';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { discordPostsJobSchema } from '@osutourney/contracts/features';
import { createChannelMessages } from '@osutourney/discord-bot';
import { createQueue, createWorker } from '@osutourney/queue';
import { digestPorts, matchAnnouncementPorts } from '@osutourney/wiring';
import { communitySources } from '../community-sources.js';
import type { WorkerContext } from '../context.js';

/** Also the most often a match card is edited. */
const EVERY_MS = 20_000;

export async function startDiscordPosts(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, tracked, watch } = context;
  const matches = matchAnnouncementPorts(dbRead, dbWrite, env.DISCORD_BOT_TOKEN);
  const digest = digestPorts(dbRead, dbWrite, env.DISCORD_BOT_TOKEN, env.FRONTEND_URL);
  const messages = createChannelMessages(env.DISCORD_BOT_TOKEN);
  const worker = createWorker(QUEUE_NAMES.discordPosts, env.REDIS_URL, async (job) => {
    const parsed = discordPostsJobSchema.safeParse(job.data);
    if (!parsed.success) throw new Error('Invalid discord posts job payload');
    if (!env.DISCORD_BOT_TOKEN) return null;
    return tracked(QUEUE_NAMES.discordPosts, job.id, parsed.data, async () => {
      const failed = [
        ...await sweepMatchPosts(matches, messages, env.FRONTEND_URL),
        ...await sendWeeklyDigests(createCommunityStore({ dbRead, dbWrite }), communitySources(dbWrite), digest),
      ];
      if (failed.length) logger.warn('discord posts failed', { failed });
      return { failed: failed.length };
    });
  });
  watch(worker, 'discord posts failed');

  const queue = createQueue(QUEUE_NAMES.discordPosts, env.REDIS_URL);
  await queue.add(QUEUE_NAMES.discordPosts, { event_id: 'discord-posts-scheduled' }, {
    jobId: 'discord-posts-scheduled',
    repeat: { every: EVERY_MS },
  });
  context.closeLast(queue);
}
