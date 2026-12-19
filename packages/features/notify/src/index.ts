import { randomUUID } from 'node:crypto';
import {
  QUEUE_NAMES,
  type EnqueueNotificationDto,
  type NotificationJob,
  type NotificationTemplateKind,
} from '@osutourney/contracts';
import { jobRuns, notifications, type DbPair } from '@osutourney/database';
import { desc, eq } from 'drizzle-orm';
import { DomainError } from '@osutourney/domain-kit';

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

function str(vars: Record<string, unknown>, key: string, fallback = ''): string {
  const value = vars[key];
  return typeof value === 'string' ? value : fallback;
}

/** Nest-aligned channel/DM content templates. */
export function buildNotificationTemplate(
  kind: NotificationTemplateKind,
  vars: Record<string, unknown> = {},
): Record<string, unknown> {
  const edition = str(vars, 'editionName', str(vars, 'edition', 'Edition'));
  const team = str(vars, 'teamName', 'team');
  const name = str(vars, 'name', str(vars, 'staffName', str(vars, 'playerName', 'someone')));

  switch (kind) {
    case 'staff_apply':
      return { type: kind, content: `**${edition}** — new staff application: ${name}` };
    case 'staff_decision': {
      const accepted = vars.accepted === true || vars.accepted === 'true';
      return {
        type: kind,
        content: `Your staff application for **${edition}** was ${accepted ? 'accepted' : 'rejected'}.`,
      };
    }
    case 'team_invite':
      return {
        type: kind,
        content: `You were invited to **${team}** in **${edition}**. Open the edition portal to accept or decline.`,
      };
    case 'team_member_added':
      return { type: kind, content: `You are now on team **${team}** in **${edition}**.` };
    case 'team_member_verify': {
      const url = str(vars, 'verifyUrl', '');
      return {
        type: kind,
        content: `You were added to **${team}** in **${edition}**. Link your osu! account to finish verification${url ? `: ${url}` : '.'}`,
      };
    }
    case 'registrations_closed': {
      const label = str(vars, 'kind', 'players') === 'staff' ? 'staff registrations' : 'player registrations';
      return { type: kind, content: `**${edition}** — ${label} are now closed.` };
    }
    case 'lifecycle':
      return {
        type: kind,
        content: `**${edition}** status is now **${str(vars, 'statusLabel', str(vars, 'status', 'updated'))}**.`,
      };
    case 'scores_locked':
      return {
        type: kind,
        content: `**${edition}** — scores locked for lobby #${str(vars, 'lobbyIndex', '?')}.`,
      };
    case 'lobby_reminder': {
      const when = str(vars, 'when', 'soon');
      const matchup = str(vars, 'matchup', 'match');
      const minutes = str(vars, 'minutes', '15');
      return {
        type: kind,
        content: `**${edition}** — ${matchup} starts in ~${minutes} min (${when} UTC).`,
        embeds: [{
          title: `${edition} — starting soon`,
          description: `${matchup} starts in ~${minutes} min.\n**When (UTC):** ${when}`,
          footer: { text: `Lobby #${str(vars, 'lobbyIndex', '')}` },
        }],
      };
    }
    case 'lobby_reschedule': {
      const when = str(vars, 'when', 'TBD');
      const matchup = str(vars, 'matchup', 'match');
      return { type: kind, content: `**${edition}** — ${matchup} rescheduled to ${when} (UTC).` };
    }
    case 'rounds_omitted': {
      const list = Array.isArray(vars.roundLabels) ? vars.roundLabels.map(String).join(', ') : str(vars, 'rounds');
      return { type: kind, content: `**${edition}** — rounds omitted by structure update: ${list}` };
    }
    case 'billing_renew_reminder':
      return {
        type: kind,
        content: `Your OsuTourney Pro for guild \`${str(vars, 'guild_id', '?')}\` ends ${str(vars, 'expiresAt', 'soon')}. Renew to keep auto-referee and Pro features.`,
      };
    case 'billing_grace':
      return {
        type: kind,
        content: `Your OsuTourney Pro for guild \`${str(vars, 'guild_id', '?')}\` is in a short grace period until ${str(vars, 'graceUntil', 'soon')}. Renew now to avoid losing Pro.`,
      };
    case 'billing_expired':
      return {
        type: kind,
        content: `OsuTourney Pro for guild \`${str(vars, 'guild_id', '?')}\` has expired. Purchase more prepaid months to restore Pro features.`,
      };
    case 'screening_results': {
      const content = str(vars, 'message', str(vars, 'preview', `**${edition}** — screening results are ready.`));
      return { type: kind, content };
    }
    default:
      return {
        type: kind,
        content: typeof vars.content === 'string'
          ? vars.content
          : (typeof vars.summary === 'string' ? vars.summary : `Notification: ${kind}`),
      };
  }
}

/** Map stored notification.payload into a Discord channel message body. */
export function buildDiscordMessageBody(payload: Record<string, unknown>): Record<string, unknown> {
  if (typeof payload.content === 'string' || payload.embeds || payload.components) {
    const body: Record<string, unknown> = {};
    if (typeof payload.content === 'string') body.content = payload.content;
    if (payload.embeds) body.embeds = payload.embeds;
    if (payload.components) body.components = payload.components;
    if (typeof payload.flags === 'number') body.flags = payload.flags;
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
): Record<string, unknown> {
  if (!template) return payload;
  const rendered = buildNotificationTemplate(template, { ...payload, ...(vars ?? {}) });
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
  await db.dbWrite.update(jobRuns)
    .set(jobRunPatch('completed', deliveryNote, now))
    .where(eq(jobRuns.id, job_run_id));
}

export async function markNotificationFailed(
  db: DbPair, notification_id: number, job_run_id: number, error: unknown,
) {
  const note = String(error);
  const now = new Date();
  await db.dbWrite.update(notifications)
    .set(deliveryPatch('failed', note, now))
    .where(eq(notifications.id, notification_id));
  await db.dbWrite.update(jobRuns)
    .set(jobRunPatch('failed', note, now))
    .where(eq(jobRuns.id, job_run_id));
}

export class NotifyService {
  constructor(private readonly db: DbPair, private readonly queue: JobQueue) {}

  async enqueueNotification(channel: string, payload: Record<string, unknown>, edition_id?: number, user_id?: number) {
    const [notification] = await this.db.dbWrite.insert(notifications).values({
      channel, payload, edition_id, user_id, type: String(payload.type ?? 'generic'), status: 'pending',
    }).returning();
    if (!notification) throw new Error('Notification could not be created');
    const event_id = randomUUID();
    const [run] = await this.db.dbWrite.insert(jobRuns).values({
      jobName: QUEUE_NAMES.notifyDeliver, jobId: event_id, status: 'queued',
      input: { notification_id: notification.id, channel, type: notification.type },
    }).returning();
    if (!run) throw new Error('Notification job run could not be created');
    const job = buildNotifyJobPayload(notification.id, run.id, event_id);
    await this.db.dbWrite.update(notifications).set({
      status: 'queued', updatedAt: new Date(),
    }).where(eq(notifications.id, notification.id));
    await this.queue.add(QUEUE_NAMES.notifyDeliver, job, { jobId: event_id });
    return { ...notification, status: 'queued', job };
  }

  enqueue(input: EnqueueNotificationDto) {
    const payload = mergeTemplatePayload(input.payload, input.template, input.vars);
    return this.enqueueNotification(input.channel, payload, input.edition_id, input.user_id);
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

export async function deliverDiscord(
  db: DbPair,
  input: NotificationJob,
  token: string,
  request: typeof fetch = fetch,
) {
  await db.dbWrite.update(jobRuns).set({ status: 'running', attempts: 1, updatedAt: new Date() })
    .where(eq(jobRuns.id, input.job_run_id));
  const [notification] = await db.dbRead.select().from(notifications)
    .where(eq(notifications.id, input.notification_id)).limit(1);
  if (!notification) throw DomainError.notFound('Notification not found');
  try {
    let deliveryNote = 'dry-run';
    if (token) {
      const target = parseDeliveryTarget(notification.channel);
      const { url, note } = await resolveDiscordPostUrl(target, token, request);
      const body = buildDiscordMessageBody(
        (typeof notification.payload === 'object' && notification.payload && !Array.isArray(notification.payload)
          ? notification.payload : { content: String(notification.payload) }) as Record<string, unknown>,
      );
      const response = await request(url, {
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
