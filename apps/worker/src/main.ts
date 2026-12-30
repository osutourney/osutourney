import { QUEUE_NAMES } from '@osutourney/contracts';
import { startBilling } from './consumers/billing.js';
import { startCommunity } from './consumers/community.js';
import { startCompetition } from './consumers/competition.js';
import { startEdition } from './consumers/edition.js';
import { startHealth } from './consumers/health.js';
import { startMappool } from './consumers/mappool.js';
import { startNotifications } from './consumers/notifications.js';
import { startOutbox } from './consumers/outbox.js';
import { startRatings } from './consumers/ratings.js';
import { startRoster } from './consumers/roster.js';
import { createWorkerContext } from './context.js';

async function main() {
  const context = await createWorkerContext();
  for (const start of [
    startHealth, startCompetition, startMappool, startCommunity, startRatings, startRoster,
    startNotifications, startEdition, startBilling,
    startOutbox,
  ]) await start(context);

  context.logger.info('Worker started', {
    queues: [
      QUEUE_NAMES.health,
      QUEUE_NAMES.competitionImportOsuScores,
      QUEUE_NAMES.mappoolGeneratePack,
      QUEUE_NAMES.mappoolRefreshStarRatings,
      QUEUE_NAMES.rosterAutoScreen,
      QUEUE_NAMES.rosterRefreshStats,
      QUEUE_NAMES.rosterDraftTurn,
      QUEUE_NAMES.notifyDeliver,
      QUEUE_NAMES.billingReconcile,
      QUEUE_NAMES.outboxEffects,
      QUEUE_NAMES.communitySurveys,
      QUEUE_NAMES.communityFollows,
      QUEUE_NAMES.ratingsRebuild,
      QUEUE_NAMES.mappoolSweepPacks,
      QUEUE_NAMES.editionLifecycle,
      QUEUE_NAMES.banchoIrcWarmup,
      QUEUE_NAMES.banchoIrcAccount,
    ],
    region: context.env.REGION,
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
