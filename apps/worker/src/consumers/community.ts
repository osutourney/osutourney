import { createNotifyService } from '@osutourney/wiring';
import { communitySources } from '../community-sources.js';
import {
  announceEvents, createCommunityStore, remindMissingVods, sendEditionSurveys, sweepFollows, sweepShifts, syncCalendar,
} from '@osutourney/community';
import { messageLook, shiftSources } from '@osutourney/wiring';
import { buildNotificationTemplate } from '@osutourney/notify';
import { createScheduledEvents } from '@osutourney/discord-bot';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { surveysJobSchema, followsJobSchema, staffShiftsJobSchema } from '@osutourney/contracts/features';
import type { StaffShiftNoticeVars } from '@osutourney/contracts/staff-notices';
import { noticeLanguage } from '@osutourney/rules/tournament-language';
import { createQueue, createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Edition surveys, notices about followed matches and the staff of the ones that move. */
export async function startCommunity(context: WorkerContext) {
  const { env, dbRead, dbWrite, tracked, watch } = context;
  const surveyNotify = createNotifyService({ dbRead, dbWrite }, createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL));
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
      const site = env.FRONTEND_URL.replace(/\/+$/, '');
      const editionPage = (tournamentId: number, editionId: number, settings: unknown) =>
        `${site}/${noticeLanguage(settings)}/tournaments/${tournamentId}/editions/${editionId}`;
      // The Discord events follow the same tick as the notices.
      if (env.DISCORD_BOT_TOKEN) {
        const discord = createScheduledEvents(env.DISCORD_BOT_TOKEN);
        await syncCalendar(
          createCommunityStore({ dbRead, dbWrite }),
          communitySources(dbWrite),
          discord,
          (place) => `${editionPage(place.tournamentId, place.editionId, place.settings)}/schedule`,
        );
        await announceEvents(
          createCommunityStore({ dbRead, dbWrite }),
          communitySources(dbWrite),
          async ({ guildId, channelId, roleId, event, item }) => {
            const message = buildNotificationTemplate('follow_update', {
              event,
              matchup: item.matchup,
              editionName: item.editionName,
              at: item.scheduledAt ? Math.floor(item.scheduledAt.getTime() / 1000) : 0,
              url: `${editionPage(item.tournamentId, item.editionId, item.tournamentSettings)}/schedule`,
            }, noticeLanguage(item.tournamentSettings), await messageLook(dbRead, item.editionId));
            if (message.disabled !== true) await discord.announce(guildId, channelId, message, roleId);
          },
        );
      }
      await remindMissingVods(
        createCommunityStore({ dbRead, dbWrite }),
        communitySources(dbWrite),
        async ({ userId, discordId, item }) => {
          await surveyNotify.enqueue({
            channel: `dm:${discordId}`,
            edition_id: item.editionId,
            user_id: userId,
            template: 'vod_reminder',
            payload: {},
            vars: {
              matchup: item.matchup,
              editionName: item.editionName,
              url: `${site}/${noticeLanguage(item.tournamentSettings)}/dashboard/${item.tournamentId}/${item.editionId}/matches`,
            },
          });
        },
      );
      return tracked(QUEUE_NAMES.communityFollows, job.id, parsed.data, () => sweepFollows(
        createCommunityStore({ dbRead, dbWrite }),
        communitySources(dbWrite),
        async ({ event, discordId, userId, item }) => {
          const edition = item ? editionPage(item.tournamentId, item.editionId, item.tournamentSettings) : '';
          const followUrl = () => {
            if (!item) return '';
            if (item.key.startsWith('match:')) return `${edition}/matches/${item.key.slice(6)}`;
            return item.isEvent ? `${edition}/schedule` : `${edition}/lobbies`;
          };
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
              url: followUrl(),
            },
          });
        },
      ));
    },
  );
  watch(followsWorker, 'follow notices failed');

  const shiftsWorker = createWorker(
    QUEUE_NAMES.communityStaffShifts,
    env.REDIS_URL,
    async (job) => {
      const parsed = staffShiftsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid staff shifts job payload');
      return tracked(QUEUE_NAMES.communityStaffShifts, job.id, parsed.data, () => sweepShifts(
        createCommunityStore({ dbRead, dbWrite }),
        shiftSources(dbWrite),
        async ({ kind, channel, userId, shiftId, role, lobbyName, editionId, editionName, at, who }) => {
          const vars: StaffShiftNoticeVars = {
            event: kind, shiftId, role, who, matchup: lobbyName, editionName,
            at: at ? Math.floor(at.getTime() / 1000) : 0,
          };
          await surveyNotify.enqueue({
            channel, edition_id: editionId, user_id: userId, template: 'staff_shift', payload: {}, vars,
          });
        },
      ));
    },
  );
  watch(shiftsWorker, 'staff shift notices failed');

  const shiftsQueue = createQueue(QUEUE_NAMES.communityStaffShifts, env.REDIS_URL);
  await shiftsQueue.add(QUEUE_NAMES.communityStaffShifts, { event_id: 'community-staff-shifts-scheduled' }, {
    jobId: 'community-staff-shifts-scheduled',
    repeat: { every: 60_000 },
  });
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
  context.closeLast(surveysQueue, followsQueue, shiftsQueue);
}
