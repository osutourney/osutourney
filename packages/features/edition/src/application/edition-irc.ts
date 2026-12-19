import type { AuditWriter } from '@osutourney/audit';
import {
  DEFAULT_IRC_HOST,
  DEFAULT_IRC_PORT,
  editionIrcConfigInputSchema,
  storedEditionIrcConfigSchema,
  type EditionIrcConfigInput,
  type EditionIrcConfigView,
  type EditionIrcTestStatus,
  type StoredEditionIrcConfig,
} from '@osutourney/contracts';
import { decryptSecret, encryptSecret } from '@osutourney/domain-kit';
import type { EditionRepository } from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

const SETTINGS_KEY = 'irc';

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function accountKeyForEdition(editionId: number): string {
  return `edition:${editionId}`;
}

export function editionIdForAccountKey(accountKey: string): number | null {
  const match = /^edition:(\d+)$/.exec(accountKey);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function readStoredIrcConfig(
  editionId: number,
  settings: Record<string, unknown>,
): StoredEditionIrcConfig | undefined {
  const raw = asObject(settings[SETTINGS_KEY]);
  if (Object.keys(raw).length === 0) return undefined;
  const parsed = storedEditionIrcConfigSchema.safeParse({
    ...raw,
    accountKey: typeof raw.accountKey === 'string' ? raw.accountKey : accountKeyForEdition(editionId),
  });
  return parsed.success ? parsed.data : undefined;
}

export function toIrcConfigView(
  config: StoredEditionIrcConfig,
  playersCanEnableAutoreferee = false,
): EditionIrcConfigView {
  const { passwordEncrypted: _passwordEncrypted, ...safe } = config;
  return { ...safe, hasPassword: true, playersCanEnableAutoreferee };
}

/** True when edition IRC credentials are present (enable flag is not required). */
export function hasIrcCredentials(config: StoredEditionIrcConfig | undefined): boolean {
  return Boolean(config?.username && config.passwordEncrypted);
}

export function resolveIrcCredentials(config: StoredEditionIrcConfig): { username: string; password: string } {
  const password = decryptSecret(config.passwordEncrypted);
  if (!password) throw new Error('IRC password is missing');
  return { username: config.username, password };
}

function writeIrcConfig(
  settings: Record<string, unknown>,
  config: StoredEditionIrcConfig | undefined,
) {
  const next = { ...settings };
  if (config) next[SETTINGS_KEY] = config;
  else delete next[SETTINGS_KEY];
  return next;
}

export async function getEditionIrcConfig(
  repo: EditionRepository,
  id: number,
): Promise<EditionIrcConfigView | null> {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const settings = asObject(row.edition.settings);
  const config = readStoredIrcConfig(id, settings);
  if (!config) return null;
  return toIrcConfigView(config, settings.playersCanEnableAutoreferee === true);
}

export async function patchEditionIrcConfig(
  repo: EditionRepository,
  audit: AuditWriter,
  id: number,
  input: EditionIrcConfigInput,
  actor_id?: string,
): Promise<EditionIrcConfigView> {
  const parsed = editionIrcConfigInputSchema.parse(input);
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const settings = asObject(row.edition.settings);
  const current = readStoredIrcConfig(id, settings);
  const encrypted = parsed.password ? encryptSecret(parsed.password) : current?.passwordEncrypted;
  if (!encrypted) throw DomainError.invalid('IRC password is required');
  const config: StoredEditionIrcConfig = {
    // Preserve legacy edition-wide flag unless explicitly sent; credentials no longer require it.
    enabled: parsed.enabled ?? current?.enabled ?? false,
    username: parsed.username,
    passwordEncrypted: encrypted,
    host: parsed.host ?? current?.host ?? DEFAULT_IRC_HOST,
    port: parsed.port ?? current?.port ?? DEFAULT_IRC_PORT,
    warmupMinutes: parsed.warmupMinutes ?? current?.warmupMinutes ?? 8,
    idleCloseMinutes: parsed.idleCloseMinutes ?? current?.idleCloseMinutes ?? 3,
    accountKey: accountKeyForEdition(id),
    testStatus: current?.testStatus ?? 'unverified',
    ...(current?.testedAt ? { testedAt: current.testedAt } : {}),
    ...(current?.lastError ? { lastError: current.lastError } : {}),
  };
  const nextSettings = writeIrcConfig(settings, config);
  if (parsed.playersCanEnableAutoreferee !== undefined) {
    nextSettings.playersCanEnableAutoreferee = parsed.playersCanEnableAutoreferee;
  }
  await repo.update(id, { settings: nextSettings } as never);
  const playersCan = nextSettings.playersCanEnableAutoreferee === true;
  const view = toIrcConfigView(config, playersCan);
  await audit({
    actor_id,
    action: 'edition.irc.updated',
    entityType: 'edition',
    entityId: String(id),
    after: view,
    metadata: { edition_id: id, accountKey: config.accountKey },
  });
  return view;
}

export async function recordEditionIrcTest(
  repo: EditionRepository,
  id: number,
  result: { ok: boolean; mode: 'connected' | 'reused' | 'failed'; error?: string },
): Promise<void> {
  const row = await repo.get(id);
  if (!row) return;
  const settings = asObject(row.edition.settings);
  const current = readStoredIrcConfig(id, settings);
  if (!current) return;
  const status: EditionIrcTestStatus = result.ok ? 'ok' : 'failed';
  const config: StoredEditionIrcConfig = {
    ...current,
    testStatus: status,
    testedAt: new Date().toISOString(),
    ...(result.error ? { lastError: result.error.slice(0, 512) } : { lastError: undefined }),
  };
  await repo.update(id, { settings: writeIrcConfig(settings, config) } as never);
}

/** Whether IRC warmup should run for a scheduled lobby. */
export function shouldWarmupLobbyIrc(opts: {
  irc: StoredEditionIrcConfig | undefined;
  lobbySettings: Record<string, unknown>;
}): boolean {
  if (!hasIrcCredentials(opts.irc)) return false;
  if (opts.lobbySettings.autorefereeEnabled === true) return true;
  // Legacy: edition-wide enabled + no explicit lobby flag yet.
  if (opts.lobbySettings.autorefereeEnabled == null && opts.irc?.enabled === true) return true;
  return false;
}
