/**
 * Header of an osu! replay (`.osr`). The input stream after it is never decompressed: everything
 * shown about a replay is in the header.
 */
import { DomainError } from '@osutourney/domain-kit';

export type OsrHeader = {
  mode: number;
  beatmapMd5: string;
  player: string;
  n300: number;
  n100: number;
  n50: number;
  geki: number;
  katu: number;
  miss: number;
  score: number;
  maxCombo: number;
  perfect: boolean;
  mods: number;
  playedAt: Date;
};

/** .NET ticks (100 ns since year 1) at the Unix epoch. */
const EPOCH_TICKS = 621_355_968_000_000_000n;

export function parseOsr(buffer: Buffer): OsrHeader {
  let offset = 0;
  const take = (length: number) => {
    if (length < 0 || offset + length > buffer.length) throw invalid();
    const slice = buffer.subarray(offset, offset + length);
    offset += length;
    return slice;
  };
  const byte = () => take(1).readUInt8();
  const short = () => take(2).readUInt16LE();
  const int = () => take(4).readInt32LE();
  const string = () => {
    const flag = byte();
    if (flag === 0) return '';
    if (flag !== 0x0b) throw invalid();
    let length = 0;
    for (let shift = 0; ; shift += 7) {
      if (shift > 28) throw invalid();
      const part = byte();
      length += (part & 0x7f) * 2 ** shift;
      if ((part & 0x80) === 0) break;
    }
    return take(length).toString('utf8');
  };

  const mode = byte();
  if (mode > 3) throw invalid();
  int(); // client version
  const beatmapMd5 = string().toLowerCase();
  const player = string();
  string(); // replay hash
  const [n300, n100, n50, geki, katu, miss] = [short(), short(), short(), short(), short(), short()];
  const score = int();
  const maxCombo = short();
  const perfect = byte() !== 0;
  const mods = int();
  string(); // life bar
  const ticks = take(8).readBigInt64LE();
  const playedAt = new Date(Number((ticks - EPOCH_TICKS) / 10_000n));
  if (!/^[0-9a-f]{32}$/.test(beatmapMd5) || Number.isNaN(playedAt.getTime())) throw invalid();
  return { mode, beatmapMd5, player, n300, n100, n50, geki, katu, miss, score, maxCombo, perfect, mods, playedAt };
}

type ReplayHits = Pick<OsrHeader, 'mode' | 'n300' | 'n100' | 'n50' | 'geki' | 'katu' | 'miss'>;

function hitsAndTotal({ mode, n300, n100, n50, geki, katu, miss }: ReplayHits): [number, number] {
  if (mode === 1) return [n300 + n100 / 2, n300 + n100 + miss];
  if (mode === 2) return [n300 + n100 + n50, n300 + n100 + n50 + katu + miss];
  if (mode === 3) {
    return [(300 * (geki + n300) + 200 * katu + 100 * n100 + 50 * n50) / 300, geki + n300 + katu + n100 + n50 + miss];
  }
  return [(300 * n300 + 100 * n100 + 50 * n50) / 300, n300 + n100 + n50 + miss];
}

/** 0–100, with the formula of each mode (the header counts mean different things in each). */
export function osrAccuracy(replay: ReplayHits): number {
  const [hit, total] = hitsAndTotal(replay);
  return total ? Math.round(hit / total * 10_000) / 100 : 0;
}

const MOD_BITS: ReadonlyArray<[number, string]> = [
  [0, 'NF'], [1, 'EZ'], [2, 'TD'], [3, 'HD'], [4, 'HR'], [5, 'SD'], [6, 'DT'], [7, 'RX'], [8, 'HT'], [9, 'NC'],
  [10, 'FL'], [11, 'AT'], [12, 'SO'], [13, 'AP'], [14, 'PF'], [20, 'FI'], [29, 'V2'], [30, 'MR'],
];

export function osrMods(bits: number): string[] {
  const mods = MOD_BITS.flatMap(([bit, name]) => (bits & (1 << bit) ? [name] : []));
  // Nightcore and Perfect also set the bit of the mod they build on.
  return mods.filter((mod) => !(mod === 'DT' && mods.includes('NC')) && !(mod === 'SD' && mods.includes('PF')));
}

function invalid() {
  return DomainError.invalid('This is not an osu! replay', 'REPLAY_INVALID');
}
