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

/** What belongs to one run of an edition: progress and dates, not rules. */
const RUN_EDITION_SETTINGS = [
  'setupCompletedAt', 'modulesSnapshot', 'appeals_open',
  'screening_results_sent_at', 'screeningResultsSentAt', 'screening_results_message_id',
  'staffRegistrationStartsAt', 'staff_registration_start', 'staffRegistrationEndsAt', 'staff_registration_end',
  'screeningStartsAt', 'screening_start', 'screeningEndsAt', 'screening_end',
] as const;

/** The settings a new edition takes from an earlier one: its rules, none of its run. */
export function copiedEditionSettings(source: unknown): JsonObject {
  const next = keepServerOwnedSettings(asRecord(source), undefined);
  for (const key of RUN_EDITION_SETTINGS) delete next[key];
  return next;
}

/**
 * The Discord layout of an earlier edition, ready to apply again: same categories, channels and
 * roles, without the ids of what was created for it (roles linked by hand stay linked).
 */
export function copiedDiscordSetup(source: unknown): JsonObject | undefined {
  const setup = asRecord(asRecord(source).discordSetup);
  const list = (value: unknown, createdKey: string) =>
    (Array.isArray(value) ? value : []).map((entry) => {
      if (typeof entry === 'string') return entry;
      const item = { ...asRecord(entry) };
      if (item.mode !== 'link' && item[createdKey] !== undefined) {
        delete item[createdKey];
        // It will be created again: with its permissions, never open to everyone.
        if (createdKey === 'discordChannelId') item.syncPermissions = true;
      }
      return item;
    });
  const template = {
    categories: list(setup.categories, 'discordCategoryId'),
    channels: list(setup.channels, 'discordChannelId'),
    roles: list(setup.roles, 'discordRoleId'),
  };
  return Object.values(template).some((entries) => entries.length > 0) ? template : undefined;
}
