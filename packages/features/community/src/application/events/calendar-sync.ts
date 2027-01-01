/**
 * Keeps the events of the Discord server like the ones staff wrote: a sweep writes only what
 * changed since the last time, so a failed run is retried and a repeated one does nothing.
 */
import { readEventLinks } from '@osutourney/contracts/events';
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityStore, EventRow } from '../../stores.js';
import { isFinalDiscordError } from './discord-errors.js';

export type CalendarData = {
  name: string;
  description: string;
  startsAt: Date;
  endsAt: Date;
  /** Where to go: a link of the event or its page. */
  location: string;
};

export type EventCalendar = {
  create(guildId: string, data: CalendarData): Promise<string>;
  /** `missing` when someone deleted it in Discord. */
  update(guildId: string, eventId: string, data: CalendarData): Promise<'ok' | 'missing'>;
  close(guildId: string, eventId: string, outcome: 'done' | 'cancelled'): Promise<void>;
};

const DEFAULT_LENGTH_MS = 60 * 60_000;
/** Events older than this are history: Discord closed them by itself. */
const LOOK_BACK_MS = 7 * 24 * 60 * 60_000;

export function calendarSignature(row: EventRow): string {
  return JSON.stringify([
    row.status, row.published, row.title, row.description,
    row.startsAt.toISOString(), row.endsAt?.toISOString() ?? null, row.links,
  ]);
}

function calendarData(row: EventRow, pageUrl: string): CalendarData {
  const links = readEventLinks(row.links);
  const lines = links.map((link) => `${link.label ? `${link.label}: ` : ''}${link.url}`);
  const location = links[0]?.url && links[0].url.length <= 100 ? links[0].url : pageUrl;
  return {
    name: row.title,
    description: [row.description, ...lines, pageUrl].filter(Boolean).join('\n').slice(0, 1000),
    startsAt: row.startsAt,
    endsAt: row.endsAt ?? new Date(row.startsAt.getTime() + DEFAULT_LENGTH_MS),
    location: location.slice(0, 100),
  };
}


export async function syncCalendar(
  store: Pick<CommunityStore, 'events'>,
  sources: CommunitySources,
  calendar: EventCalendar,
  pageUrl: (place: { tournamentId: number; editionId: number; settings: unknown }) => string,
  now = new Date(),
): Promise<{ written: number }> {
  const rows = (await store.events.forCalendar(new Date(now.getTime() - LOOK_BACK_MS)))
    .filter((row) => row.discordSynced !== calendarSignature(row));
  if (!rows.length) return { written: 0 };
  const editions = new Map((await sources.editions([...new Set(rows.map((row) => row.edition_id))]))
    .map((row) => [row.id, row]));
  const tournaments = new Map((await sources.tournaments([...new Set([...editions.values()].map((row) => row.tournament_id))]))
    .map((row) => [row.id, row]));

  let written = 0;
  for (const row of rows) {
    const edition = editions.get(row.edition_id);
    const tournament = edition && tournaments.get(edition.tournament_id);
    if (!edition || !tournament || edition.status === 'draft') continue;
    const guildId = row.discordGuildId ?? await sources.guildOfEdition(row.edition_id);
    if (!guildId) continue;
    const signature = calendarSignature(row);
    const save = (discordEventId: string | null) => store.events.update(row.id, {
      discordEventId, discordGuildId: discordEventId ? guildId : null, discordSynced: signature, discordError: null,
    });
    try {
      const data = calendarData(row, pageUrl({
        tournamentId: tournament.id, editionId: edition.id, settings: tournament.settings,
      }));
      const upcoming = row.startsAt > now;
      const wanted = row.published && row.status === 'scheduled';
      if (!row.discordEventId) {
        // Discord takes no event in the past.
        await save(wanted && upcoming ? await calendar.create(guildId, data) : null);
      } else if (!wanted) {
        await calendar.close(guildId, row.discordEventId, row.status === 'done' && row.published ? 'done' : 'cancelled');
        await save(null);
      } else if (await calendar.update(guildId, row.discordEventId, data) === 'ok') {
        await save(row.discordEventId);
      } else {
        await save(upcoming ? await calendar.create(guildId, data) : null);
      }
      written += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(JSON.stringify({
        service: 'community', level: 'warn', message: 'discord event failed', event_id: row.id, error: message,
      }));
      if (isFinalDiscordError(error)) await store.events.update(row.id, { discordSynced: signature, discordError: message });
    }
  }
  return { written };
}
