/**
 * The bot's messages an edition can restyle (`editions.settings.messageTemplates`). Only what staff
 * changed is stored; the rest follows the built-in template of the tournament's language.
 */
import { z } from 'zod';

export const MESSAGE_TYPES = [
  'match_results', 'match_live', 'match_ping', 'stream_started', 'bracket_advance', 'bracket_champion',
  'mappool_released', 'weekly_digest',
  'follow_scheduled', 'follow_rescheduled', 'follow_unscheduled', 'follow_cancelled', 'follow_reminder',
  'follow_started', 'follow_result',
  'lobby_reminder', 'lobby_reschedule', 'scores_locked', 'vod_reminder',
  'registrations_closed', 'lifecycle', 'rounds_omitted', 'edition_survey',
  'team_invite', 'team_member_added', 'team_member_verify',
  'staff_apply', 'staff_decision',
  'staff_shift_moved', 'staff_shift_reminder', 'staff_shift_unanswered', 'staff_shift_vacancy',
  'staff_shift_covered', 'staff_shift_backup',
] as const;
export const messageTypeSchema = z.enum(MESSAGE_TYPES);
export type MessageType = z.infer<typeof messageTypeSchema>;

const text = (max: number) => z.string().max(max).optional();

export const messageFieldSchema = z.object({
  name: z.string().max(256), value: z.string().max(1024), inline: z.boolean().optional(),
});
export type MessageField = z.infer<typeof messageFieldSchema>;

/** An empty string removes that part of the built-in message. */
export const messageTemplateSchema = z.object({
  enabled: z.boolean().optional(),
  /** Text above the embed; the only place where a role can be mentioned. */
  content: text(2000),
  /** `edition` (default), `winner` (match results) or `#rrggbb`. */
  color: z.string().regex(/^(edition|winner|#[0-9a-fA-F]{6})$/).optional(),
  author: text(256),
  authorIcon: text(500),
  title: text(256),
  url: text(500),
  description: text(4000),
  fields: z.array(messageFieldSchema).max(25).optional(),
  thumbnail: text(500),
  image: text(500),
  footer: text(2048),
  /** Shows the moment the message is about next to the footer. */
  timestamp: z.boolean().optional(),
  redEmoji: text(64),
  blueEmoji: text(64),
  /** When the weekly digest goes out, in the edition's timezone; `weekday` 0 is Sunday. */
  schedule: z.object({ weekday: z.number().int().min(0).max(6), hour: z.number().int().min(0).max(23) }).optional(),
});
export type MessageTemplate = z.infer<typeof messageTemplateSchema>;

export const messageTemplatesSchema = z.record(messageTypeSchema, messageTemplateSchema);
export type MessageTemplates = Partial<Record<MessageType, MessageTemplate>>;

/** Each entry is read on its own: a broken one falls back to the built-in message. */
export function readMessageTemplates(editionSettings: unknown): MessageTemplates {
  const stored = editionSettings && typeof editionSettings === 'object'
    ? (editionSettings as Record<string, unknown>).messageTemplates : undefined;
  if (!stored || typeof stored !== 'object') return {};
  return Object.fromEntries(MESSAGE_TYPES.flatMap((type) => {
    const parsed = messageTemplateSchema.safeParse((stored as Record<string, unknown>)[type]);
    return parsed.success ? [[type, parsed.data]] : [];
  }));
}

/** Saving one template; `null` restores the built-in one. */
export const saveMessageTemplateSchema = z.object({
  type: messageTypeSchema,
  template: messageTemplateSchema.nullable(),
});
export type SaveMessageTemplateDto = z.infer<typeof saveMessageTemplateSchema>;

/** What the editor needs besides the defaults it already has. */
export const messageTemplatesViewSchema = z.object({
  language: z.enum(['es', 'en']),
  color: z.string().nullable(),
  logo: z.string().nullable(),
  banner: z.string().nullable(),
  editionName: z.string(),
  templates: messageTemplatesSchema,
  /** Keys of the channels the Discord setup has, to send a test to. */
  channels: z.array(z.string()),
});
export type MessageTemplatesView = z.infer<typeof messageTemplatesViewSchema>;

/** Posting the template as edited, with made-up values, to one of the setup's channels. */
export const testMessageSchema = z.object({
  type: messageTypeSchema,
  template: messageTemplateSchema,
  channel: z.string().min(1).max(64),
});
export type TestMessageDto = z.infer<typeof testMessageSchema>;
