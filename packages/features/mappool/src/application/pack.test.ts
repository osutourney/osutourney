import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { packPolicy } from './pack-sweep.js';
import { mappackSignature, zipPack } from './pack.js';


describe('mappack', () => {
  it('lives until its edition is over', () => {
    expect(packPolicy({ status: 'active' })).toBe('keep');
    expect(packPolicy({ status: 'completed' })).toBe('drop');
    expect(packPolicy({ status: 'archived' })).toBe('drop');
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
