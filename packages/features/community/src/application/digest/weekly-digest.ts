/** Once a week, what is coming up in an edition: its matches and events of the next seven days. */
import { plainName } from '@osutourney/rules/discord-embed';
import { editionMessage, editionTemplate, type MessageEdition, type MessageTournament } from '@osutourney/rules/edition-message';
import { messageChannel } from '@osutourney/rules/message-channels';
import { discordChannel } from '@osutourney/rules/discord-setup';
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore } from '../../stores.js';
import { eventItems, itemsFor, type FollowItem } from '../follows/follow-items.js';

const WEEK_MS = 7 * 24 * 60 * 60_000;
const LINES = 20;

export type DigestEdition = MessageEdition & {
  id: number; tournament: MessageTournament; guildId: string | null;
  /** The schedule page of the edition. */
  url: string;
};

export type DigestPorts = {
  editions(): Promise<DigestEdition[]>;
  /** Marks the digest of that day as sent; `false` when it already was. */
  claim(key: string): Promise<boolean>;
  wasSent(key: string): Promise<boolean>;
  post(message: { guildId: string; channelId: string } & NonNullable<ReturnType<typeof editionMessage>>): Promise<unknown>;
};

/** Day of the week, hour and date as they read in that timezone; UTC when it is not a known one. */
export function localMoment(now: Date, timeZone: unknown) {
  const format = (zone: string) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((part) => [part.type, part.value]));
  let parts: Record<string, string>;
  try {
    parts = format(typeof timeZone === 'string' && timeZone ? timeZone : 'UTC');
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    parts = format('UTC');
  }
  return {
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday!),
    hour: Number(parts.hour),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function digestLines(items: readonly FollowItem[], now: Date): string[] {
  return items
    .filter((item) => !item.hidden && !item.cancelled && !item.finished && item.scheduledAt
      && item.scheduledAt.getTime() >= now.getTime() && item.scheduledAt.getTime() - now.getTime() <= WEEK_MS)
    .sort((a, b) => a.scheduledAt!.getTime() - b.scheduledAt!.getTime())
    .map((item) => `<t:${Math.floor(item.scheduledAt!.getTime() / 1000)}:f> · ${plainName(item.matchup)}`);
}

async function send(
  edition: DigestEdition, store: Pick<CommunityStore, 'events'>, sources: CommunitySources, ports: DigestPorts, now: Date,
) {
  const template = editionTemplate('weekly_digest', edition, edition.tournament);
  if (template.enabled !== true || !edition.guildId) return;
  const channelId = discordChannel(edition.settings, messageChannel('weekly_digest'));
  const schedule = template.schedule ?? { weekday: 1, hour: 12 };
  const moment = localMoment(now, (edition.settings as Record<string, unknown> | null)?.timezone);
  if (!channelId || moment.weekday !== schedule.weekday || moment.hour < schedule.hour) return;
  const key = `weekly-digest:${edition.id}:${moment.date}`;
  if (await ports.wasSent(key)) return;
  const lines = digestLines([
    ...await itemsFor(sources, [], await sources.matchIdsOfEdition(edition.id)),
    ...await eventItems(sources, await store.events.ofEdition(edition.id)),
  ], now);
  if (!lines.length) return;
  const shown = lines.slice(0, LINES);
  if (lines.length > LINES) shown.push(`+${lines.length - LINES}`);
  const message = editionMessage('weekly_digest', edition, edition.tournament, {
    list: { raw: shown.join('\n') }, count: lines.length, url: { raw: edition.url },
  });
  // Claimed before posting: a lost digest is better than one repeated every minute.
  if (message && await ports.claim(key)) await ports.post({ ...message, guildId: edition.guildId, channelId });
}

export async function sendWeeklyDigests(
  store: Pick<CommunityStore, 'events'>, sources: CommunitySources, ports: DigestPorts, now = new Date(),
) {
  const failed: Array<{ editionId: number; error: string }> = [];
  for (const edition of await ports.editions()) {
    try {
      await send(edition, store, sources, ports, now);
    } catch (error) {
      failed.push({ editionId: edition.id, error: String(error) });
    }
  }
  return failed;
}
