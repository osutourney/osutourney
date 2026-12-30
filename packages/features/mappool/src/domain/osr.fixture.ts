/** Builds the header of a `.osr` for tests. */
export function osrFile(input: {
  mode?: number; md5?: string; player?: string; n300?: number; n100?: number; miss?: number; mods?: number;
}): Buffer {
  const parts: Buffer[] = [];
  const number = (size: number, value: number) => {
    const part = Buffer.alloc(size);
    part.writeIntLE(value, 0, size);
    parts.push(part);
  };
  const string = (value: string) => {
    const bytes = Buffer.from(value, 'utf8');
    parts.push(Buffer.from([0x0b, bytes.length]), bytes);
  };
  number(1, input.mode ?? 0);
  number(4, 20261231);
  string(input.md5 ?? 'a'.repeat(32));
  string(input.player ?? 'player');
  string('b'.repeat(32));
  for (const count of [input.n300 ?? 100, input.n100 ?? 0, 0, 0, 0, input.miss ?? 0]) number(2, count);
  number(4, 123456);
  number(2, 321);
  number(1, 0);
  number(4, input.mods ?? 0);
  string('');
  const ticks = Buffer.alloc(8);
  ticks.writeBigInt64LE(621_355_968_000_000_000n + BigInt(Date.parse('2027-01-02T03:04:05Z')) * 10_000n);
  parts.push(ticks);
  return Buffer.concat(parts);
}
