import { describe, expect, it, vi } from 'vitest';
import type { CommunitySources } from '../../domain/sources.js';
import type { EventRow, EventStore } from '../../stores.js';
import { calendarSignature, syncCalendar, type EventCalendar } from './calendar-sync.js';

const now = new Date('2027-01-01T12:00:00Z');
const row = (patch: Partial<EventRow> = {}): EventRow => ({
  id: 1, edition_id: 2, kind: 'showcase', title: 'QF showcase', description: '', status: 'scheduled',
  startsAt: new Date('2027-01-02T12:00:00Z'), endsAt: null, audience: 'followers',
  links: [{ url: 'https://twitch.tv/cup', label: 'Stream' }], published: true, created_by: null,
  discordGuildId: null, discordEventId: null, discordSynced: null, discordError: null,
  discordChannelId: null, discordRoleId: null, announced: null,
  createdAt: now, updatedAt: now, ...patch,
});

function run(event: EventRow, calendar: Partial<EventCalendar> = {}) {
  const events = { forCalendar: vi.fn(async () => [event]), update: vi.fn() };
  const client = {
    create: vi.fn(async () => '99'), update: vi.fn(async () => 'ok' as const), close: vi.fn(), ...calendar,
  };
  const sources = {
    editions: async () => [{ id: 2, status: 'active', tournament_id: 3 }],
    tournaments: async () => [{ id: 3, settings: {} }],
    guildOfEdition: async () => 'g1',
  };
  const done = syncCalendar(
    { events: events as unknown as EventStore }, sources as unknown as CommunitySources,
    client, () => 'https://site/schedule', now,
  );
  return { done, events, client };
}

describe('syncCalendar', () => {
  it('creates a new event with its first link as the place', async () => {
    const { done, client, events } = run(row());
    expect(await done).toEqual({ written: 1 });
    expect(client.create).toHaveBeenCalledWith('g1', expect.objectContaining({ location: 'https://twitch.tv/cup' }));
    expect(events.update).toHaveBeenCalledWith(1, expect.objectContaining({ discordEventId: '99' }));
  });

  it('writes nothing while nothing changed', async () => {
    const event = row({ discordEventId: '99' });
    const { done, client } = run({ ...event, discordSynced: calendarSignature(event) });
    expect(await done).toEqual({ written: 0 });
    expect(client.update).not.toHaveBeenCalled();
  });

  it('closes a cancelled one and forgets its id', async () => {
    const { done, client, events } = run(row({ status: 'cancelled', discordEventId: '99', discordGuildId: 'g1' }));
    await done;
    expect(client.close).toHaveBeenCalledWith('g1', '99', 'cancelled');
    expect(events.update).toHaveBeenCalledWith(1, expect.objectContaining({ discordEventId: null }));
  });

  it('keeps the reason of a refusal and retries an outage', async () => {
    const refused = run(row(), { create: vi.fn(async () => { throw Object.assign(new Error('no permission'), { status: 403 }); }) });
    await refused.done;
    expect(refused.events.update).toHaveBeenCalledWith(1, expect.objectContaining({ discordError: 'no permission' }));
    const down = run(row(), { create: vi.fn(async () => { throw new Error('network'); }) });
    await down.done;
    expect(down.events.update).not.toHaveBeenCalled();
  });
});
