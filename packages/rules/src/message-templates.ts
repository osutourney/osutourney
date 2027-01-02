/**
 * Draws a message template with its values: as a Discord message with one embed, and as the text
 * someone pastes by hand. The same for the editor preview, the bot and the copy button.
 */
import type { MessageTemplate, MessageType } from '@osutourney/contracts/message-templates';
import { botEmbed, EMBED_LIMITS, EMBED_TONES, plainName, type DiscordEmbed } from './discord-embed.js';
import { DEFAULT_MESSAGES } from './message-defaults.js';
import type { TournamentLanguage } from './tournament-language.js';

export const DISCORD_MESSAGE_MAX = 2000;

/** Strings are names people chose and are escaped; `raw` is text the platform wrote. */
export type TemplateValue = string | number | Date | { raw: string } | null | undefined;
export type TemplateValues = Record<string, TemplateValue>;

export type MessageStyle = {
  /** `#rrggbb` of the edition. */
  color?: string | null;
  /** The colour of the side that won. */
  winnerColor?: number;
};

export function defaultMessageTemplate(type: MessageType, language: TournamentLanguage): MessageTemplate {
  return DEFAULT_MESSAGES[language][type];
}

export const resolveMessageTemplate = (
  type: MessageType, language: TournamentLanguage, custom?: MessageTemplate,
): MessageTemplate => ({ ...defaultMessageTemplate(type, language), ...custom });

/** What the template changes of the built-in one, to store; `null` when nothing. */
export function changedMessageTemplate(
  type: MessageType, language: TournamentLanguage, template: MessageTemplate,
): MessageTemplate | null {
  const base = defaultMessageTemplate(type, language) as Record<string, unknown>;
  const changed = Object.entries(template)
    .filter(([key, value]) => value !== undefined && JSON.stringify(value) !== JSON.stringify(base[key]));
  return changed.length ? Object.fromEntries(changed) : null;
}

const TOKEN = /\{\{\s*(\w+)\s*\}\}/g;

export const templateTokens = (value: string) => [...value.matchAll(TOKEN)].map((match) => match[1]!);

/** `markdown` renders Discord timestamps; titles, authors and footers cannot. */
type Slot = 'markdown' | 'plain' | 'url';

const utc = (date: Date) => `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

function shown(name: string, value: TemplateValue, slot: Slot): string {
  if (value == null) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    if (slot !== 'markdown') return utc(value);
    return `<t:${Math.floor(value.getTime() / 1000)}:${name.endsWith('Relative') ? 'R' : 'F'}>`;
  }
  if (typeof value === 'object') return value.raw;
  return slot === 'markdown' ? plainName(String(value)) : String(value);
}

/** Marks where an unknown value was, to take the space and dangling separators around it. */
const GAP = '\u0000';
const tidy = (line: string) => (line.includes(GAP)
  ? line.replace(/ ?\u0000/g, '').replace(/\s+[-–|]\s*$|^\s*[-–|]?\s+/g, '').trimEnd()
  : line);

/**
 * Fills a text. A line, or a part of it between ` · `, whose values are all unknown is left out.
 */
function fill(text: string | undefined, values: TemplateValues, slot: Slot): string {
  if (!text) return '';
  const lines = text.split('\n').flatMap((line) => {
    if (!line.trim()) return [''];
    const parts = line.split(' · ').flatMap((part) => {
      const names = templateTokens(part);
      if (names.length && names.every((name) => !shown(name, values[name], slot))) return [];
      return [part.replace(TOKEN, (_, name: string) => shown(name, values[name], slot) || GAP)];
    });
    const joined = tidy(parts.join(' · '));
    return joined ? [joined] : [];
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const webUrl = (text: string | undefined, values: TemplateValues) => {
  const url = fill(text, values, 'url').trim();
  return /^https?:\/\/\S+$/.test(url) ? url : undefined;
};

function colorOf(template: MessageTemplate, style: MessageStyle): number {
  if (template.color === 'winner' && style.winnerColor !== undefined) return style.winnerColor;
  const hex = template.color?.startsWith('#') ? template.color : style.color;
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? Number.parseInt(hex.slice(1), 16) : EMBED_TONES.brand;
}

export type RenderedMessage = {
  content?: string;
  embeds: DiscordEmbed[];
  /** Only the roles written in the template's text can be pinged. */
  allowed_mentions: { parse: []; roles?: string[]; users?: string[] };
  components?: unknown[];
};

const rolesIn = (text: string | undefined) => [...(text ?? '').matchAll(/<@&(\d{1,32})>/g)].map((match) => match[1]!);

const sizeOf = (embed: DiscordEmbed) => [
  embed.title, embed.description, embed.author?.name, embed.footer?.text,
  ...(embed.fields ?? []).flatMap((field) => [field.name, field.value]),
].reduce((total, value) => total + (value?.length ?? 0), 0);

export function renderMessage(
  template: MessageTemplate, values: TemplateValues, style: MessageStyle = {}, at?: Date | null,
): RenderedMessage {
  const embed = botEmbed({
    title: fill(template.title, values, 'plain'),
    url: webUrl(template.url, values),
    description: fill(template.description, values, 'markdown'),
    author: { name: fill(template.author, values, 'plain'), iconUrl: webUrl(template.authorIcon, values) },
    footer: fill(template.footer, values, 'plain'),
  });
  embed.color = colorOf(template, style);
  const fields = (template.fields ?? []).flatMap((field) => {
    const value = fill(field.value, values, 'markdown');
    if (!value) return [];
    const name = fill(field.name, values, 'plain') || '\u200b';
    return [{ name: name.slice(0, 256), value: value.slice(0, 1024), inline: field.inline ?? false }];
  }).slice(0, 25);
  if (fields.length) embed.fields = fields;
  const thumbnail = webUrl(template.thumbnail, values);
  if (thumbnail) embed.thumbnail = { url: thumbnail };
  const image = webUrl(template.image, values);
  if (image) embed.image = { url: image };
  if (template.timestamp && at && !Number.isNaN(at.getTime())) embed.timestamp = at.toISOString();
  while (embed.fields?.length && sizeOf(embed) > EMBED_LIMITS.total) embed.fields.pop();

  const content = fill(template.content, values, 'markdown').slice(0, DISCORD_MESSAGE_MAX);
  const roles = rolesIn(template.content);
  const empty = !embed.title && !embed.description && !embed.fields && !embed.author && !embed.footer && !image;
  return {
    ...(content ? { content } : {}),
    embeds: empty ? [] : [embed],
    allowed_mentions: { parse: [], ...(roles.length ? { roles } : {}) },
  };
}

/** Keeps a pasted message from unfurling every link. */
const quietLinks = (text: string) => text.replace(/\]\((https?:\/\/[^\s)]+)\)/g, '](<$1>)');

/** The same message as plain Discord markdown: no colour or pictures, staff by name only. */
export function renderMessageText(template: MessageTemplate, values: TemplateValues): string {
  const title = fill(template.title, values, 'plain');
  const url = webUrl(template.url, values);
  const footer = fill(template.footer, values, 'markdown');
  return [
    fill(template.content, values, 'markdown'),
    title ? `### ${url ? `[${plainName(title)}](<${url}>)` : plainName(title)}` : '',
    quietLinks(fill(template.description, values, 'markdown')),
    ...(template.fields ?? []).map((field) => {
      const value = quietLinks(fill(field.value, values, 'markdown'));
      if (!value) return '';
      const name = fill(field.name, values, 'plain');
      return name ? `**${name}**\n${value}` : value;
    }),
    fill(template.author, values, 'markdown'),
    footer ? `-# ${footer}` : '',
  ].filter(Boolean).join('\n');
}
