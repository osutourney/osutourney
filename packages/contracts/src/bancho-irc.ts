import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';

export const DEFAULT_IRC_HOST = 'irc.ppy.sh';
export const DEFAULT_IRC_PORT = 6667;
const ircHostSchema = z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.-]+$/);
const ircPortSchema = z.number().int().min(1).max(65535);

/** IRC account config stored under `editions.settings.irc` (camelCase in JSON). */
export const editionIrcConfigInputSchema = z.object({
  /**
   * @deprecated Edition-wide autoref enable. Credentials may exist without this.
   * Autoref is enabled per lobby (`lobbies.settings.autorefereeEnabled`).
   * Kept optional for backward-compatible saves; omitted → preserve stored value.
   */
  enabled: z.boolean().optional(),
  username: z.string().min(1).max(64),
  /** Omit on update to keep the stored encrypted password. */
  password: z.string().min(1).max(256).optional(),
  /** Bancho IRC server. Defaults to the official one (`irc.ppy.sh:6667`). */
  host: ircHostSchema.optional(),
  port: ircPortSchema.optional(),
  /** Internal tuning, not shown in the UI: omitted → keep stored value (defaults 8 / 3). */
  warmupMinutes: z.number().int().min(5).max(10).optional(),
  idleCloseMinutes: z.number().int().min(1).max(30).optional(),
  /** Persisted at `editions.settings.playersCanEnableAutoreferee`, not inside `irc`. */
  playersCanEnableAutoreferee: z.boolean().optional(),
});
export type EditionIrcConfigInput = z.infer<typeof editionIrcConfigInputSchema>;

export const editionIrcTestStatusSchema = z.enum(['unverified', 'ok', 'failed']);
export type EditionIrcTestStatus = z.infer<typeof editionIrcTestStatusSchema>;

/** Persisted shape. Password is AES-GCM ciphertext from `@osutourney/domain-kit`. */
export const storedEditionIrcConfigSchema = z.object({
  /**
   * @deprecated Prefer lobby `autorefereeEnabled`. Still read by warmup for
   * editions that have not migrated to per-lobby enable.
   */
  enabled: z.boolean().default(false),
  username: z.string().min(1).max(64),
  accountKey: z.string().regex(/^edition:\d+$/),
  passwordEncrypted: z.string().min(1),
  host: ircHostSchema.default(DEFAULT_IRC_HOST),
  port: ircPortSchema.default(DEFAULT_IRC_PORT),
  warmupMinutes: z.number().int().min(5).max(10).default(8),
  idleCloseMinutes: z.number().int().min(1).max(30).default(3),
  testStatus: editionIrcTestStatusSchema.default('unverified'),
  testedAt: z.string().datetime().optional(),
  lastError: z.string().max(512).optional(),
});
export type StoredEditionIrcConfig = z.infer<typeof storedEditionIrcConfigSchema>;

/** API response — never exposes the password or ciphertext. */
export const editionIrcConfigViewSchema = storedEditionIrcConfigSchema.omit({ passwordEncrypted: true }).extend({
  hasPassword: z.literal(true),
  /**
   * Whether captains/players may enable autoreferee on their lobby.
   * Stored at `editions.settings.playersCanEnableAutoreferee` (not inside `irc`).
   */
  playersCanEnableAutoreferee: z.boolean().default(false),
});
export type EditionIrcConfigView = z.infer<typeof editionIrcConfigViewSchema>;

export const banchoIrcAccountCommandTypeSchema = z.enum(['ensure', 'test']);

/**
 * Commands consumed by the Bancho session broker. `ensure` is idempotent per
 * account/lobby/window; `test` opens a short-lived connection only when no
 * live session owns the account.
 */
export const banchoIrcAccountCommandSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  type: banchoIrcAccountCommandTypeSchema,
  accountKey: z.string().regex(/^edition:\d+$/),
  lobby_id: z.coerce.number().int().positive().optional(),
  warmupMinutes: z.number().int().min(0).max(10).optional(),
  requestedAt: z.string().datetime(),
});
export type BanchoIrcAccountCommand = z.infer<typeof banchoIrcAccountCommandSchema>;

/** Cron payload: scan lobbies entering the IRC warmup window. */
export const ircWarmupJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  requestedAt: z.string().datetime(),
});
export type IrcWarmupJob = z.infer<typeof ircWarmupJobSchema>;

export const ircSessionStatsSchema = z.object({
  accountKey: z.string(),
  connected: z.boolean(),
  refs: z.number().int().nonnegative(),
  reservations: z.number().int().nonnegative(),
  channels: z.number().int().nonnegative(),
  ownerWorkerId: z.string(),
  idleUntil: z.string().datetime().optional(),
});
export type IrcSessionStats = z.infer<typeof ircSessionStatsSchema>;
