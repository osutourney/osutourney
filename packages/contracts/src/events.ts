/**
 * Events staff announce on an edition (a showcase, a seed reveal…): their stored shape,
 * the inputs that write them and the presets of the common ones.
 */
import { z } from 'zod';
import { idSchema } from './ids.js';
import { httpUrlSchema } from './json.js';

export const eventKindSchema = z.enum([
  'custom', 'showcase', 'seed_reveal', 'group_draw', 'bracket_reveal', 'player_meeting', 'qualifier', 'stream',
]);
export type EventKind = z.infer<typeof eventKindSchema>;

/** Icon names of the sheets (the sidebar uses them too) that a link may carry. */
export const eventIconSchema = z.enum([
  'link', 'youtube', 'twitch', 'discord', 'live', 'video', 'music', 'table', 'file-text', 'list-numbers',
  'calendar', 'users', 'trophy', 'gift', 'download', 'play', 'info', 'external-link',
]);
export type EventIcon = z.infer<typeof eventIconSchema>;

export const eventColorSchema = z.enum(['sky', 'violet', 'rose', 'amber', 'teal']);
export type EventColor = z.infer<typeof eventColorSchema>;

export const EVENT_PRESETS: Record<EventKind, { icon: EventIcon; color: EventColor }> = {
  custom: { icon: 'calendar', color: 'sky' },
  showcase: { icon: 'music', color: 'violet' },
  seed_reveal: { icon: 'list-numbers', color: 'amber' },
  group_draw: { icon: 'users', color: 'teal' },
  bracket_reveal: { icon: 'trophy', color: 'amber' },
  player_meeting: { icon: 'discord', color: 'violet' },
  qualifier: { icon: 'play', color: 'sky' },
  stream: { icon: 'live', color: 'rose' },
};

const ICON_BY_HOST: Array<[RegExp, EventIcon]> = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)twitch\.tv$/, 'twitch'],
  [/(^|\.)(discord\.gg|discord\.com)$/, 'discord'],
  [/^docs\.google\.com$/, 'table'],
  [/(^|\.)forms\.gle$/, 'file-text'],
  [/(^|\.)challonge\.com$/, 'list-numbers'],
  [/(^|\.)osu\.ppy\.sh$/, 'music'],
  [/(^|\.)drive\.google\.com$/, 'download'],
];

/** The icon a link gets when nobody chose one. */
export function eventLinkIcon(url: string): EventIcon {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'docs.google.com' && parsed.pathname.startsWith('/forms')) return 'file-text';
    return ICON_BY_HOST.find(([host]) => host.test(parsed.hostname))?.[1] ?? 'link';
  } catch {
    return 'link';
  }
}

export const eventLinkSchema = z.object({
  url: httpUrlSchema(500),
  label: z.string().trim().max(60).default(''),
  /** Empty: taken from the address. */
  icon: eventIconSchema.nullish(),
  color: eventColorSchema.nullish(),
});
export type EventLink = z.infer<typeof eventLinkSchema>;

export function readEventLinks(value: unknown): EventLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const parsed = eventLinkSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

/** `followers` asked to hear about it; `participants` also tells every player and staff member. */
export const eventAudienceSchema = z.enum(['followers', 'participants']);
export type EventAudience = z.infer<typeof eventAudienceSchema>;

export const eventStatusSchema = z.enum(['scheduled', 'done', 'cancelled']);
export type EventStatus = z.infer<typeof eventStatusSchema>;

const discordId = z.string().regex(/^\d{5,25}$/).nullable();

const eventFields = z.object({
  /** Where to announce it, and who to mention there. */
  discordChannelId: discordId,
  discordRoleId: discordId,
  kind: eventKindSchema,
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(900),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable(),
  audience: eventAudienceSchema,
  links: z.array(eventLinkSchema).max(10),
  /** A hidden event is a staff note: not public, not told, not in Discord. */
  published: z.boolean(),
});

const endsAfterStart = (value: { startsAt?: Date; endsAt?: Date | null }) =>
  !value.startsAt || !value.endsAt || value.endsAt > value.startsAt;

export const createEventSchema = eventFields.extend({
  description: eventFields.shape.description.default(''),
  endsAt: eventFields.shape.endsAt.default(null),
  audience: eventAudienceSchema.default('followers'),
  links: eventFields.shape.links.default([]),
  published: z.boolean().default(true),
  discordChannelId: discordId.default(null),
  discordRoleId: discordId.default(null),
}).refine(endsAfterStart, { message: 'The end must be after the start', path: ['endsAt'] });
export type CreateEventDto = z.infer<typeof createEventSchema>;

export const updateEventSchema = eventFields.extend({ status: eventStatusSchema }).partial()
  .refine(endsAfterStart, { message: 'The end must be after the start', path: ['endsAt'] });
export type UpdateEventDto = z.infer<typeof updateEventSchema>;

export const editionEventViewSchema = z.object({
  id: idSchema,
  edition_id: idSchema,
  kind: eventKindSchema,
  title: z.string(),
  description: z.string(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable(),
  status: eventStatusSchema,
  audience: eventAudienceSchema,
  links: z.unknown(),
  published: z.boolean(),
  /** Why the Discord server does not show it, when it should. */
  discordError: z.string().nullable(),
  discordChannelId: z.string().nullable(),
  discordRoleId: z.string().nullable(),
});

/** Text channels and roles of the edition's server, to pick where an event is announced. */
export type EventDiscordTargets = {
  channels: Array<{ id: string; name: string }>;
  roles: Array<{ id: string; name: string }>;
};
export type EditionEventView = z.infer<typeof editionEventViewSchema>;
