import { QUEUE_NAMES } from '@osutourney/contracts';
import { createMemberRoleStore, DiscordGuildService, DiscordRoleSync, syncMemberRoles } from '@osutourney/discord-bot';
import { createQueue, createWorker } from '@osutourney/queue';
import { memberRoleSources, roleSyncSources } from '@osutourney/wiring';
import type { WorkerContext } from '../context.js';

/** Keeps the Discord roles of players, teams and staff up to date. */
export async function startMemberRoles(context: WorkerContext) {
  const { env, dbRead, dbWrite, watch } = context;
  const guild = new DiscordGuildService(env.DISCORD_BOT_TOKEN, { retryable: true });
  const roles = new DiscordRoleSync(roleSyncSources({ dbRead, dbWrite }), guild);
  const worker = createWorker(QUEUE_NAMES.discordMemberRoles, env.REDIS_URL, async () => {
    if (!env.DISCORD_BOT_TOKEN) return;
    await syncMemberRoles(memberRoleSources({ dbRead, dbWrite }), createMemberRoleStore(dbWrite), guild, {
      ensureTeamRole: async (teamId) => (await roles.ensureTeamRole(teamId))?.roleId ?? null,
    });
  });
  watch(worker, 'discord member roles failed');

  const queue = createQueue(QUEUE_NAMES.discordMemberRoles, env.REDIS_URL);
  await queue.add(QUEUE_NAMES.discordMemberRoles, {}, { jobId: 'discord-member-roles-scheduled', repeat: { every: 60_000 } });
  context.closeLast(queue);
}
