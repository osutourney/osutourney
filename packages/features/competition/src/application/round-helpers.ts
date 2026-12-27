function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function isQualifierRound(round: { name?: string; settings?: unknown }): boolean {
  const settings = asObject(round.settings);
  const type = String(settings.type ?? '').toLowerCase();
  const code = String(settings.code ?? '').toLowerCase();
  if (type === 'qualifiers' || code === 'qualifiers') return true;
  return String(round.name ?? '').toLowerCase().includes('qual');
}

export function isGroupsRound(round: { settings?: unknown }): boolean {
  const settings = asObject(round.settings);
  return [settings.type, settings.code].some((value) => String(value ?? '').toLowerCase() === 'groups');
}

/** Order-insensitive so a jsonb round trip never looks like a change. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameJson(left[key], right[key]));
}
