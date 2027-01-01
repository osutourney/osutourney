/** The matches and events of an edition as an `.ics` file any calendar can subscribe to. */
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore } from '../../stores.js';
import { eventItems, itemsFor, type FollowItem } from '../follows/follow-items.js';

const DEFAULT_LENGTH_MS = 60 * 60_000;

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

const text = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 octets continue on the next one, after a space (RFC 5545). */
function fold(line: string): string {
  const parts: string[] = [];
  let part = '';
  for (const char of line) {
    if (Buffer.byteLength(part + char) > 74) {
      parts.push(part);
      part = '';
    }
    part += char;
  }
  parts.push(part);
  return parts.join('\r\n ');
}

export function buildIcs(name: string, items: FollowItem[], now = new Date()): string {
  const entries = items.flatMap((item) => {
    if (!item.scheduledAt || item.hidden) return [];
    const end = item.isEvent && item.endedAt ? item.endedAt : new Date(item.scheduledAt.getTime() + DEFAULT_LENGTH_MS);
    return [
      'BEGIN:VEVENT',
      `UID:${item.key.replace(':', '-')}@osutourney`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(item.scheduledAt)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${text(item.matchup)}`,
      `DESCRIPTION:${text(item.editionName)}`,
      ...(item.cancelled ? ['STATUS:CANCELLED'] : []),
      'END:VEVENT',
    ];
  });
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OsuTourney//Calendar//EN', `X-WR-CALNAME:${text(name)}`,
    ...entries, 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

/** Undefined for an edition the public cannot see. */
export async function editionCalendar(
  store: Pick<CommunityStore, 'events'>, sources: CommunitySources, editionId: number,
): Promise<string | undefined> {
  const edition = await sources.edition(editionId);
  if (!edition || edition.status === 'draft') return undefined;
  const items = [
    ...await itemsFor(sources, [], await sources.matchIdsOfEdition(editionId)),
    ...await eventItems(sources, await store.events.ofEdition(editionId)),
  ];
  return buildIcs(items[0]?.editionName ?? edition.name, items);
}
