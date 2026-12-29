import { updateJobRun, createJobRun } from '@osutourney/jobs';
import { randomUUID } from 'node:crypto';
import { QUEUE_NAMES } from '@osutourney/contracts';
import {
  type EnqueueNotificationDto,
  type NotificationJob,
  type NotificationTemplateKind,
} from '@osutourney/contracts/platform-features';
import { noticeLanguage, type TournamentLanguage } from '@osutourney/contracts/tournament-language';
import { notifications, type DbPair } from '@osutourney/database';
import { desc, eq } from 'drizzle-orm';
import { DomainError } from '@osutourney/domain-kit';
import { buildNotificationTemplate } from './templates.js';

export { buildNotificationTemplate } from './templates.js';

type JobQueue = { add(name: string, data: NotificationJob, options?: { jobId?: string }): Promise<unknown> };

export type NotificationDeliveryStatus = 'sent' | 'failed';

export type DeliveryTarget =
  | { mode: 'webhook'; url: string }
  | { mode: 'channel'; channelId: string }
  | { mode: 'dm'; discordUserId: string };

/** Build the BullMQ / JobRun payload for a notification delivery. */
export function buildNotifyJobPayload(
  notification_id: number,
  job_run_id: number,
  event_id = randomUUID(),
): NotificationJob {
  return { event_id, notification_id, job_run_id };
}

/**
 * Resolve delivery target from channel string.
 * Supports webhook URLs, `dm:<discordUserId>`, `channel:<id>`, or raw channel snowflake.
 */
export function parseDeliveryTarget(channel: string): DeliveryTarget {
  if (channel.startsWith('http://') || channel.startsWith('https://')) {
    return { mode: 'webhook', url: channel };
  }
  if (channel.startsWith('dm:')) {
    return { mode: 'dm', discordUserId: channel.slice(3).trim() };
  }
  if (channel.startsWith('channel:')) {
    return { mode: 'channel', channelId: channel.slice(8).trim() };
  }
  return { mode: 'channel', channelId: channel };
}

/** Map stored notification.payload into a Discord channel message body. */
export function buildDiscordMessageBody(payload: Record<string, unknown>): Record<string, unknown> {
  if (typeof payload.content === 'string' || payload.embeds || payload.components) {
    const body: Record<string, unknown> = {};
    if (typeof payload.content === 'string') body.content = payload.content;
    if (payload.embeds) body.embeds = payload.embeds;
    if (payload.components) body.components = payload.components;
    if (typeof payload.flags === 'number') body.flags = payload.flags;
    // Templates carry names that players choose: they never ping anyone.
    if (typeof payload.type === 'string') body.allowed_mentions = { parse: [] };
    return body;
  }
  if (typeof payload.message === 'string') return { content: payload.message };
  if (typeof payload.text === 'string') return { content: payload.text };
  if (typeof payload.type === 'string') {
    return { content: typeof payload.summary === 'string' ? payload.summary : `Notification: ${payload.type}` };
  }
  return { content: JSON.stringify(payload) };
}

export function mergeTemplatePayload(
  payload: Record<string, unknown>,
  template?: NotificationTemplateKind,
  vars?: Record<string, unknown>,
  language?: TournamentLanguage,
): Record<string, unknown> {
  if (!template) return payload;
  const rendered = buildNotificationTemplate(template, { ...payload, ...(vars ?? {}) }, language);
  return { ...payload, ...rendered, type: template };
}

export function deliveryPatch(status: NotificationDeliveryStatus, note: string, at = new Date()) {
  return status === 'sent'
    ? { status: 'sent' as const, sentAt: at, deliveryNote: note, updatedAt: at }
    : { status: 'failed' as const, deliveryNote: note, updatedAt: at };
}

export function jobRunPatch(status: 'completed' | 'failed', note: string, at = new Date()) {
  return status === 'completed'
    ? { status: 'completed' as const, output: { deliveryNote: note }, finishedAt: at, updatedAt: at }
    : { status: 'failed' as const, error: note, finishedAt: at, updatedAt: at };
}

export async function markNotificationSent(
  db: DbPair, notification_id: number, job_run_id: number, deliveryNote = 'discord',
) {
  const now = new Date();
  await db.dbWrite.update(notifications)
    .set(deliveryPatch('sent', deliveryNote, now))
    .where(eq(notifications.id, notification_id));
  await updateJobRun(db.dbWrite, job_run_id, jobRunPatch('completed', deliveryNote, now));
}

export async function markNotificationFailed(
  db: DbPair, notification_id: number, job_run_id: number, error: unknown,
) {
  const note = String(error);
  const now = new Date();
  await db.dbWrite.update(notifications)
    .set(deliveryPatch('failed', note, now))
    .where(eq(notifications.id, notification_id));
  await updateJobRun(db.dbWrite, job_run_id, jobRunPatch('failed', note, now));
}

export class NotifyService {
  constructor(
    private readonly db: DbPair,
    private readonly queue: JobQueue,
    /** Tournament settings, which carry the language of a notice. */
    private readonly settings: {
      ofEdition(editionId: number): Promise<unknown>;
      ofGuild(guildId: string): Promise<unknown>;
    },
  ) {}

  async enqueueNotification(channel: string, payload: Record<string, unknown>, edition_id?: number, user_id?: number) {
    const [notification] = await this.db.dbWrite.insert(notifications).values({
      channel, payload, edition_id, user_id, type: String(payload.type ?? 'generic'), status: 'pending',
    }).returning();
    if (!notification) throw new Error('Notification could not be created');
    const event_id = randomUUID();
    const [run] = await createJobRun(this.db.dbWrite, {
      jobName: QUEUE_NAMES.notifyDeliver, jobId: event_id, status: 'queued',
      input: { notification_id: notification.id, channel, type: notification.type },
    });
    if (!run) throw new Error('Notification job run could not be created');
    const job = buildNotifyJobPayload(notification.id, run.id, event_id);
    await this.db.dbWrite.update(notifications).set({
      status: 'queued', updatedAt: new Date(),
    }).where(eq(notifications.id, notification.id));
    await this.queue.add(QUEUE_NAMES.notifyDeliver, job, { jobId: event_id });
    return { ...notification, status: 'queued', job };
  }

  async enqueue(input: EnqueueNotificationDto) {
    const language = input.template ? await this.language(input) : undefined;
    const payload = mergeTemplatePayload(input.payload, input.template, input.vars, language);
    return this.enqueueNotification(input.channel, payload, input.edition_id, input.user_id);
  }

  /** Language of the edition's tournament, or of the server's one for notices without edition. */
  private async language(input: EnqueueNotificationDto): Promise<TournamentLanguage> {
    const guildId = input.vars?.guild_id;
    if (input.edition_id == null && typeof guildId !== 'string') return noticeLanguage(null);
    const settings = input.edition_id != null
      ? await this.settings.ofEdition(input.edition_id)
      : await this.settings.ofGuild(String(guildId));
    return noticeLanguage(settings);
  }

  listNotifications() {
    return this.db.dbRead.select().from(notifications).orderBy(desc(notifications.createdAt));
  }

  markSent(notification_id: number, job_run_id: number, deliveryNote = 'discord') {
    return markNotificationSent(this.db, notification_id, job_run_id, deliveryNote);
  }

  markFailed(notification_id: number, job_run_id: number, error: unknown) {
    return markNotificationFailed(this.db, notification_id, job_run_id, error);
  }
}

async function resolveDiscordPostUrl(
  target: DeliveryTarget,
  token: string,
  request: typeof fetch,
): Promise<{ url: string; note: string }> {
  if (target.mode === 'webhook') return { url: target.url, note: 'discord-webhook' };
  if (target.mode === 'channel') {
    return { url: `https://discord.com/api/v10/channels/${target.channelId}/messages`, note: 'discord-channel' };
  }
  const open = await request('https://discord.com/api/v10/users/@me/channels', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bot ${token}`,
    },
    body: JSON.stringify({ recipient_id: target.discordUserId }),
  });
  if (!open.ok) throw new Error(`Discord DM open failed (${open.status})`);
  const channel = await open.json() as { id?: number };
  if (!channel.id) throw new Error('Discord DM channel missing id');
  return { url: `https://discord.com/api/v10/channels/${channel.id}/messages`, note: 'discord-dm' };
}

const MAX_RETRY_AFTER_MS = 30_000;
const RATE_LIMIT_TRIES = 4;

/** Repeats a request Discord refused with 429, after the time it asks for. */
export function honoringRateLimit(
  request: typeof fetch,
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): typeof fetch {
  return async (input, init) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await request(input, init);
      if (response.status !== 429 || attempt === RATE_LIMIT_TRIES) return response;
      const seconds = Number(response.headers.get('retry-after') ?? 1);
      await sleep(Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Number.isFinite(seconds) ? seconds : 1) * 1000));
    }
  };
}

export async function deliverDiscord(
  db: DbPair,
  input: NotificationJob,
  token: string,
  request: typeof fetch = fetch,
) {
  const call = honoringRateLimit(request);
  await updateJobRun(db.dbWrite, input.job_run_id, { status: 'running', attempts: 1 });
  const [notification] = await db.dbRead.select().from(notifications)
    .where(eq(notifications.id, input.notification_id)).limit(1);
  if (!notification) throw DomainError.notFound('Notification not found');
  // A retry after Discord accepted the message must not post it again.
  if (notification.status === 'sent') {
    await updateJobRun(db.dbWrite, input.job_run_id, { status: 'completed' });
    return { deliveryNote: 'already-sent' };
  }
  try {
    let deliveryNote = 'dry-run';
    if (token) {
      const target = parseDeliveryTarget(notification.channel);
      const { url, note } = await resolveDiscordPostUrl(target, token, call);
      const body = buildDiscordMessageBody(
        (typeof notification.payload === 'object' && notification.payload && !Array.isArray(notification.payload)
          ? notification.payload : { content: String(notification.payload) }) as Record<string, unknown>,
      );
      const response = await call(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(target.mode === 'webhook' ? {} : { authorization: `Bot ${token}` }),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Discord delivery failed (${response.status})`);
      deliveryNote = note;
    }
    await markNotificationSent(db, notification.id, input.job_run_id, deliveryNote);
    return { deliveryNote };
  } catch (error) {
    await markNotificationFailed(db, notification.id, input.job_run_id, error);
    throw error;
  }
}
