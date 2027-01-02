import { z } from 'zod';
import { idSchema } from './ids.js';
import { messageVersionSchema } from './messaging.js';

export const healthJobPayloadSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  requestedAt: z.string().datetime(),
  source: z.enum(['api', 'ws', 'manual']).default('manual'),
});

export type HealthJobPayload = z.infer<typeof healthJobPayloadSchema>;

/** Per-worker queue used to route IRC account jobs to the session lease owner. */
export const banchoIrcAccountQueueName = (workerId: string) => `bancho.irc.account.${workerId}`;

export const QUEUE_NAMES = {
  health: 'health',
  competitionImportOsuScores: 'competition.import-osu-scores',
  mappoolGeneratePack: 'mappool.generate-pack',
  /** Cron: star ratings still unknown, asked to osu! with the slot's mods */
  mappoolRefreshStarRatings: 'mappool.refresh-star-ratings',
  notifyDeliver: 'notify.deliver',
  editionLifecycle: 'edition.lifecycle',
  communitySurveys: 'community.surveys',
  communityFollows: 'community.follows',
  communityStaffShifts: 'community.staff-shifts',
  discordMemberRoles: 'discord.member-roles',
  discordPosts: 'discord.posts',
  outboxEffects: 'outbox.effects',
  ratingsRebuild: 'ratings.rebuild',
  mappoolSweepPacks: 'mappool.sweep-packs',
  /** Re-encodes an upload; the API waits for the answer */
  mediaOptimize: 'media.optimize',
  /** Cron: top_n qualifier standings → bracket when delay elapsed */
  /** Bulk approve players that pass edition eligibility during screening */
  rosterAutoScreen: 'roster.auto-screen',
  rosterRefreshStats: 'roster.refresh-stats',
  /** Ends the turns of captain drafts whose time ran out */
  rosterDraftTurn: 'roster.draft-turn',
  banchoIrcCommands: 'bancho.irc.commands',
  /** Session broker: lazy connect/reuse/idle-close and config tests */
  banchoIrcAccount: 'bancho.irc.account',
  /** Cron: ensure IRC sessions for lobbies inside the warmup window */
  banchoIrcWarmup: 'bancho.irc.warmup',
  /** Shared claim queue when no sticky workers are registered yet */
  banchoLobbyDispatch: 'bancho.lobby.dispatch',
  /** Redis pub/sub channel for IRC → lobby workers (not BullMQ) */
  banchoIrcEventsChannel: 'bancho:irc:events',
} as const;

/** BullMQ queue for a sticky bancho lobby worker */
export function banchoLobbyQueueName(workerId: string): string {
  return `bancho.lobby.${workerId}`;
}

export const lifecycleJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  job_run_id: idSchema.optional(),
});
