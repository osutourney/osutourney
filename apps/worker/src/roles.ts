import type { WorkerEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { startCommunity } from './consumers/community.js';
import { startCompetition } from './consumers/competition.js';
import { startDiscordPosts } from './consumers/discord-posts.js';
import { startEdition } from './consumers/edition.js';
import { startHealth } from './consumers/health.js';
import { startMedia } from './consumers/media.js';
import { startMappool } from './consumers/mappool.js';
import { startMemberRoles } from './consumers/member-roles.js';
import { startNotifications } from './consumers/notifications.js';
import { startOutbox } from './consumers/outbox.js';
import { startRatings } from './consumers/ratings.js';
import { startRoster } from './consumers/roster.js';
import type { WorkerContext } from './context.js';

type Consumers = { start: (context: WorkerContext) => unknown; queues: string[] };
type Role = Exclude<WorkerEnv['WORKER_ROLE'], 'all'>;

/** Which consumers each service runs. Every queue belongs to exactly one role. */
export const ROLES: Record<Role, Consumers[]> = {
  jobs: [
    { start: startHealth, queues: [QUEUE_NAMES.health] },
    { start: startMedia, queues: [QUEUE_NAMES.mediaOptimize] },
    { start: startCompetition, queues: [QUEUE_NAMES.competitionImportOsuScores] },
    { start: startCommunity, queues: [QUEUE_NAMES.communitySurveys, QUEUE_NAMES.communityFollows, QUEUE_NAMES.communityStaffShifts] },
    { start: startRoster, queues: [QUEUE_NAMES.rosterAutoScreen, QUEUE_NAMES.rosterRefreshStats, QUEUE_NAMES.rosterDraftTurn] },
    { start: startEdition, queues: [QUEUE_NAMES.editionLifecycle, QUEUE_NAMES.banchoIrcWarmup, QUEUE_NAMES.banchoIrcAccount] },
  ],
  // Everything that talks to Discord: a slow or rate limited API holds up nothing else.
  discord: [
    { start: startNotifications, queues: [QUEUE_NAMES.notifyDeliver] },
    { start: startOutbox, queues: [QUEUE_NAMES.outboxEffects] },
    { start: startMemberRoles, queues: [QUEUE_NAMES.discordMemberRoles] },
    { start: startDiscordPosts, queues: [QUEUE_NAMES.discordPosts] },
  ],
  // The heavy ones: rating rebuilds and mappacks.
  ratings: [
    { start: startRatings, queues: [QUEUE_NAMES.ratingsRebuild] },
    { start: startMappool, queues: [QUEUE_NAMES.mappoolGeneratePack, QUEUE_NAMES.mappoolRefreshStarRatings, QUEUE_NAMES.mappoolSweepPacks] },
  ],
};

export const runsRole = (running: WorkerEnv['WORKER_ROLE'], role: Role) => running === 'all' || running === role;

export const consumersOf = (running: WorkerEnv['WORKER_ROLE']) =>
  (Object.keys(ROLES) as Role[]).filter((role) => runsRole(running, role)).flatMap((role) => ROLES[role]);
