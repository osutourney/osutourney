import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { packPolicy } from './pack-sweep.js';
import { mappackSignature, zipPack } from './pack.js';

const now = new Date('2030-01-10T00:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe('mappack', () => {
  it('is paused for a week after the donation ends, then dropped', () => {
    expect(packPolicy({ status: 'active', donorLapsedAt: null }, now)).toBe('keep');
    expect(packPolicy({ status: 'active', donorLapsedAt: daysAgo(6) }, now)).toBe('pause');
    expect(packPolicy({ status: 'active', donorLapsedAt: daysAgo(7) }, now)).toBe('drop');
    expect(packPolicy({ status: 'completed', donorLapsedAt: null }, now)).toBe('drop');
  });

  it('is zipped from the shared sets on the way out', async () => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of zipPack(
      [{ path: 'a', fileName: '10 A.osz' }, { path: 'b', fileName: '20 B.osz' }],
      async (path) => (async function* () { yield new TextEncoder().encode(path); })(),
    )) chunks.push(chunk);
    const files = unzipSync(Buffer.concat(chunks));
    expect(Object.keys(files)).toEqual(['10 A.osz', '20 B.osz']);
    expect(new TextDecoder().decode(files['20 B.osz'])).toBe('b');
    expect(mappackSignature([3, 1, 3])).toBe('1,3');
  });
});
