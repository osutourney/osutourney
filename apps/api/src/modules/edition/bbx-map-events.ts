import { EVENT_PRESETS, eventLinkIcon, readEventLinks, type EventKind } from '@osutourney/contracts/events';
import type { EventRow } from '@osutourney/community';
import { str, whenOf, type BbxMapContext } from './bbx-map-shared.js';

const TONES = { scheduled: 'info', done: 'success', cancelled: 'error' } as const;
const HOUR_MS = 60 * 60_000;

function mapEvent(row: EventRow, ctx: BbxMapContext) {
  const kind = row.kind as EventKind;
  const status = row.status as keyof typeof TONES;
  const over = (row.endsAt ?? new Date(row.startsAt.getTime() + 3 * HOUR_MS)) < (ctx.now ?? new Date());
  return {
    id: row.id,
    kind,
    kindLabelKey: `edition.eventKinds.${kind}`,
    kindLabel: null,
    title: row.title,
    description: str(row.description) ?? '',
    status,
    statusTone: TONES[status],
    statusLabelKey: `edition.eventStatus.${status}`,
    statusLabel: null,
    isUpcoming: status === 'scheduled' && !over,
    startsAt: whenOf(row.startsAt, ctx),
    endsAt: row.endsAt ? whenOf(row.endsAt, ctx) : null,
    ...EVENT_PRESETS[kind],
    links: readEventLinks(row.links).map((link) => ({
      href: link.url,
      label: link.label || new URL(link.url).hostname,
      icon: link.icon ?? eventLinkIcon(link.url),
      color: link.color ?? null,
    })),
  };
}

/** Published events: the upcoming ones in order, then the past ones, newest first. */
export function mapEvents(rows: EventRow[], ctx: BbxMapContext) {
  const events = rows.filter((row) => row.published).map((row) => mapEvent(row, ctx));
  return [
    ...events.filter((event) => event.isUpcoming),
    ...events.filter((event) => !event.isUpcoming).reverse(),
  ];
}
