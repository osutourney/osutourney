import { readTournament } from '@osutourney/tournament';
import { communitySources } from '../community-sources.js';
import { readGuildTournamentSettings } from '@osutourney/tournament';
import { NotifyService, createNotificationStore } from '@osutourney/notify';
import { createCommunityStore, sendEditionSurveys, sweepFollows } from '@osutourney/community';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { surveysJobSchema, followsJobSchema } from '@osutourney/contracts/features';
import { noticeLanguage } from '@osutourney/contracts/tournament-language';
import { readEditionWithTournament } from '@osutourney/edition';
import { createQueue, createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Edition surveys and notices about followed matches. */
export async function startCommunity(context: WorkerContext) {
  const { env, dbRead, dbWrite, tracked, watch } = context;
  const surveyNotify = new NotifyService(createNotificationStore({ dbRead, dbWrite }), createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL), {
            ofEdition: async (id) => (await readEditionWithTournament(dbRead, id, readTournament))?.tournamentSettings,
            ofGuild: (guildId) => readGuildTournamentSettings(dbRead, guildId),
          });
  const surveysWorker = createWorker(
    QUEUE_NAMES.communitySurveys,
    env.REDIS_URL,
    async (job) => {
      const parsed = surveysJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid edition surveys job payload');
      return tracked(QUEUE_NAMES.communitySurveys, job.id, parsed.data, () => sendEditionSurveys(
        createCommunityStore({ dbRead, dbWrite }),
        communitySources(dbWrite),
        async (edition, discordId, userId) => {
          const site = env.FRONTEND_URL.replace(/\/+$/, '');
          const language = noticeLanguage(edition.tournamentSettings);
          await surveyNotify.enqueue({
            channel: `dm:${discordId}`,
            edition_id: edition.id,
            user_id: userId,
            template: 'edition_survey',
            payload: {},
            vars: {
              editionName: `${edition.tournamentName} · ${edition.name}`,
              surveyUrl: `${site}/${language}/tournaments/${edition.tournamentId}/editions/${edition.id}#reviews`,
            },
          });
        },
      ));
    },
  );
  watch(surveysWorker, 'edition surveys failed');

  const followsWorker = createWorker(
    QUEUE_NAMES.communityFollows,
    env.REDIS_URL,
    async (job) => {
      const parsed = followsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid follows job payload');
      return tracked(QUEUE_NAMES.communityFollows, job.id, parsed.data, () => sweepFollows(
        createCommunityStore({ dbRead, dbWrite }),
        communitySources(dbWrite),
        async ({ event, discordId, userId, item }) => {
          const site = env.FRONTEND_URL.replace(/\/+$/, '');
          const language = noticeLanguage(item?.tournamentSettings);
          const edition = item ? `${site}/${language}/tournaments/${item.tournamentId}/editions/${item.editionId}` : '';
          await surveyNotify.enqueue({
            channel: `dm:${discordId}`,
            edition_id: item?.editionId,
            user_id: userId,
            template: 'follow_update',
            payload: {},
            vars: {
              event,
              matchup: item?.matchup,
              editionName: item?.editionName ?? '',
              at: item?.scheduledAt ? Math.floor(item.scheduledAt.getTime() / 1000) : 0,
              url: !item ? '' : item.key.startsWith('match:') ? `${edition}/matches/${item.key.slice(6)}` : `${edition}/lobbies`,
            },
          });
        },
      ));
    },
  );
  watch(followsWorker, 'follow notices failed');

  const surveysQueue = createQueue(QUEUE_NAMES.communitySurveys, env.REDIS_URL);
  await surveysQueue.add(QUEUE_NAMES.communitySurveys, { event_id: 'edition-surveys-scheduled' }, {
    jobId: 'edition-surveys-scheduled',
    repeat: { every: 5 * 60_000 },
  });
  const followsQueue = createQueue(QUEUE_NAMES.communityFollows, env.REDIS_URL);
  await followsQueue.add(QUEUE_NAMES.communityFollows, { event_id: 'community-follows-scheduled' }, {
    jobId: 'community-follows-scheduled',
    repeat: { every: 60_000 },
  });
  context.closeLast(surveysQueue, followsQueue);
}
