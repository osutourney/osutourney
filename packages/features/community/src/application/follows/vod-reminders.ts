/**
 * Asks the streamer of a finished match for its video. A match nobody was assigned to stream
 * has no video to ask for.
 */
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore } from '../../stores.js';
import { itemsFor, type FollowItem } from './follow-items.js';

export const VOD_PREFIX = 'vod:';
/** Time to upload before asking. */
const WAIT_MS = 2 * 60 * 60_000;
const LOOK_BACK_MS = 7 * 24 * 60 * 60_000;

export type VodReminder = { userId: number; discordId: string; item: FollowItem };

export async function remindMissingVods(
  store: Pick<CommunityStore, 'follows'>,
  sources: CommunitySources,
  send: (reminder: VodReminder) => Promise<void>,
  now = new Date(),
): Promise<{ sent: number }> {
  const due = (await sources.matchesAwaitingVod(new Date(now.getTime() - LOOK_BACK_MS)))
    .filter((match) => now.getTime() - match.endedAt.getTime() >= WAIT_MS && match.streamerIds.length > 0);
  if (!due.length) return { sent: 0 };
  const asked = new Set((await store.follows.allStates()).map((state) => `${state.user_id}/${state.itemKey}`));
  // The first streamer is the main one.
  const pending = due.filter((match) => !asked.has(`${match.streamerIds[0]}/${VOD_PREFIX}${match.matchId}`));
  if (!pending.length) return { sent: 0 };
  const items = new Map((await itemsFor(sources, [], pending.map((match) => match.matchId)))
    .map((item) => [item.key, item]));
  const people = new Map((await sources.people(pending.map((match) => match.streamerIds[0]!)))
    .map((person) => [person.id, person.discordId]));
  let sent = 0;
  for (const match of pending) {
    const userId = match.streamerIds[0]!;
    const item = items.get(`match:${match.matchId}`);
    const discordId = people.get(userId);
    if (!item || !discordId) continue;
    try {
      await send({ userId, discordId, item });
      await store.follows.saveState(userId, `${VOD_PREFIX}${match.matchId}`, { resultSent: true, updatedAt: now });
      sent += 1;
    } catch (error) {
      console.warn(JSON.stringify({
        service: 'community', level: 'warn', message: 'vod reminder failed', match_id: match.matchId,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }
  return { sent };
}
