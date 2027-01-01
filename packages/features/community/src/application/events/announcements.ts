/**
 * Posts an event in the channel staff picked, mentioning their role, at the same moments
 * followers hear of it. What the channel already knows is kept on the event.
 */
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore, EventRow } from '../../stores.js';
import { eventItems, type FollowItem } from '../follows/follow-items.js';
import { nextNotice, type FollowEvent, type Known } from '../follows/follow-sweep.js';
import { isFinalDiscordError } from './discord-errors.js';

export type Announcement = {
  guildId: string;
  channelId: string;
  roleId: string | null;
  event: FollowEvent;
  item: FollowItem;
};

/** A notice older than this is not looked for any more. */
const LOOK_BACK_MS = 24 * 60 * 60_000;

function readKnown(value: unknown): Known | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  const date = (raw: unknown) => (typeof raw === 'string' ? new Date(raw) : null);
  return { scheduledAt: date(row.scheduledAt), remindedFor: date(row.remindedFor), resultSent: row.resultSent === true };
}

const writeKnown = (known: Known) => ({
  scheduledAt: known.scheduledAt?.toISOString() ?? null,
  remindedFor: known.remindedFor?.toISOString() ?? null,
  resultSent: known.resultSent,
});

export async function announceEvents(
  store: Pick<CommunityStore, 'events'>,
  sources: CommunitySources,
  post: (announcement: Announcement) => Promise<void>,
  now = new Date(),
): Promise<{ posted: number }> {
  const rows = (await store.events.startingSince(new Date(now.getTime() - LOOK_BACK_MS)))
    .filter((row) => row.published && row.discordChannelId);
  const items = new Map((await eventItems(sources, rows)).map((item) => [item.key, item]));
  let posted = 0;
  for (const row of rows) {
    const item = items.get(`event:${row.id}`);
    if (!item) continue;
    const before = readKnown(row.announced);
    const { event, known } = nextNotice(item, before, false, now);
    const next = writeKnown(known);
    if (before && JSON.stringify(writeKnown(before)) === JSON.stringify(next)) continue;
    if (event && !await send(store, sources, post, row, event, item)) continue;
    await store.events.update(row.id, { announced: next });
    if (event) posted += 1;
  }
  return { posted };
}

/** False when it should be tried again. */
async function send(
  store: Pick<CommunityStore, 'events'>,
  sources: CommunitySources,
  post: (announcement: Announcement) => Promise<void>,
  row: EventRow,
  event: FollowEvent,
  item: FollowItem,
) {
  const guildId = await sources.guildOfEdition(row.edition_id);
  if (!guildId) return true;
  try {
    await post({ guildId, channelId: row.discordChannelId!, roleId: row.discordRoleId, event, item });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(JSON.stringify({
      service: 'community', level: 'warn', message: 'event announcement failed', event_id: row.id, error: message,
    }));
    if (!isFinalDiscordError(error)) return false;
    await store.events.update(row.id, { discordError: message });
    return true;
  }
}
