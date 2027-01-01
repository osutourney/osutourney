import { describe, expect, it, vi } from 'vitest';

const enqueue = vi.hoisted(() => vi.fn());
vi.mock('@osutourney/bancho-bot', () => ({ enqueueBanchoAddref: enqueue }));
vi.mock('../competition-runtime.js', () => ({ banchoIrcQueue: {} }));

const { addrefStreamers, lobbyStreamerIds } = await import('./streamer-addref.js');

const room = { id: 4, externalId: '123', status: 'running', settings: { autorefereeEnabled: true, streamer_ids: [7, 8] } };
const users = async () => [{ osuId: '1001' }, { osuId: null }];

describe('addrefStreamers', () => {
  it('queues every streamer with an osu! account in an open room of the bot', async () => {
    expect(await addrefStreamers(room, lobbyStreamerIds(room), users)).toBe(1);
    expect(enqueue).toHaveBeenCalledWith({}, 4, { externalId: '123', osuId: '1001' });
  });

  it('does nothing without a room of the bot', async () => {
    expect(await addrefStreamers({ ...room, status: 'closed' }, [7], users)).toBe(0);
    expect(await addrefStreamers({ ...room, settings: {} }, [7], users)).toBe(0);
  });
});
