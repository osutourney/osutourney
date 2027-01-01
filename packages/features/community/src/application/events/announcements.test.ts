import { describe, expect, it, vi } from 'vitest';
import type { CommunitySources } from '../../domain/sources.js';
import type { EventRow, EventStore } from '../../stores.js';
import { announceEvents } from './announcements.js';

const now = new Date('2027-01-01T12:00:00Z');
const startsAt = new Date('2027-01-02T12:00:00Z');

function run(patch: Partial<EventRow>, post = vi.fn(async () => {})) {
  const row = {
    id: 1, edition_id: 2, title: 'Seeds', status: 'scheduled', startsAt, endsAt: null, published: true,
    discordChannelId: '10000', discordRoleId: '20000', announced: null, ...patch,
  } as EventRow;
  const events = { startingSince: vi.fn(async () => [row]), update: vi.fn() };
  const sources = {
    editions: async () => [{ id: 2, status: 'active', tournament_id: 3, name: 'E' }],
    tournaments: async () => [{ id: 3, name: 'Cup', settings: {} }],
    guildOfEdition: async () => 'g1',
  };
  const done = announceEvents(
    { events: events as unknown as EventStore }, sources as unknown as CommunitySources, post, now,
  );
  return { done, events, post };
}

describe('announceEvents', () => {
  it('posts a new date with the role, once', async () => {
    const first = run({});
    expect(await first.done).toEqual({ posted: 1 });
    expect(first.post).toHaveBeenCalledWith(expect.objectContaining({ event: 'scheduled', roleId: '20000' }));
    const announced = first.events.update.mock.calls[0]![1].announced;
    const again = run({ announced });
    expect(await again.done).toEqual({ posted: 0 });
    expect(again.events.update).not.toHaveBeenCalled();
  });

  it('retries an outage and gives up on a refusal', async () => {
    const down = run({}, vi.fn(async () => { throw new Error('network'); }));
    await down.done;
    expect(down.events.update).not.toHaveBeenCalled();
    const refused = run({}, vi.fn(async () => { throw Object.assign(new Error('no access'), { status: 403 }); }));
    await refused.done;
    expect(refused.events.update).toHaveBeenCalledWith(1, { discordError: 'no access' });
  });

  it('says nothing without a channel', async () => {
    const { done, post } = run({ discordChannelId: null });
    await done;
    expect(post).not.toHaveBeenCalled();
  });
});
