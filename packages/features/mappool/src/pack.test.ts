import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { buildMappack } from './pack.js';

const osz = new Uint8Array([0x50, 0x4b, 1, 2]);
const store = () => ({ put: vi.fn(async (_path: string, _body: Buffer) => {}), publicUrl: (path: string) => `/cdn/${path}` });

describe('mappack', () => {
  it('holds each set once, named after its song', async () => {
    const blob = store();
    const result = await buildMappack([1, 2, 3], {
      describe: async (id) => ({ beatmapSetId: id === 3 ? 20 : 10, artist: 'A/B', title: 'Song?' }),
      download: async () => osz,
    }, blob);
    expect(result).toMatchObject({ sets: 2, url: expect.stringMatching(/^\/cdn\/mappool\/pack\/.+\.zip$/) });
    expect(Object.keys(unzipSync(blob.put.mock.calls[0]![1]))).toEqual(['10 AB - Song.osz', '20 AB - Song.osz']);
  });

  it('publishes nothing when a map is missing', async () => {
    const blob = store();
    await expect(buildMappack([1], {
      describe: async () => ({ beatmapSetId: 10 }),
      download: async () => { throw new Error('The mirror answered 404 for set 10'); },
    }, blob)).rejects.toThrow('404');
    expect(blob.put).not.toHaveBeenCalled();
  });
});
