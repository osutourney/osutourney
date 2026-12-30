type JsonObject = Record<string, unknown>;

const asRecord = (value: unknown): JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};

/** Keys of `editions.settings` that only the server writes, each through its own endpoint. */
export const SERVER_OWNED_EDITION_SETTINGS = [
  'irc', 'discordSetup', 'branding', 'brandingTheme', 'brandingSnapshotAt',
] as const;

/** Edition row without the IRC credentials (`settings.irc`): use it for responses and audit entries. */
export function withoutEditionSecrets<T>(row: T): T {
  const settings = asRecord(asRecord(row).settings);
  if (!('irc' in settings)) return row;
  const { irc: _irc, ...safe } = settings;
  return { ...row, settings: safe };
}

/** Settings sent by a form, with the server-owned keys as they are stored now. */
export function keepServerOwnedSettings(incoming: JsonObject, stored: unknown): JsonObject {
  const next = { ...incoming };
  const current = asRecord(stored);
  for (const key of SERVER_OWNED_EDITION_SETTINGS) {
    if (key in current) next[key] = current[key];
    else delete next[key];
  }
  return next;
}
