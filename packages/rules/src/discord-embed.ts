/** The one look of the bot's messages: a coloured bar, a title, a short body and a footer. */

export const EMBED_TONES = {
  brand: 0x7cc4ff,
  accent: 0xb9a0ff,
  success: 0x57f287,
  warning: 0xfee75c,
  danger: 0xed4245,
  red: 0xed4245,
  blue: 0x3498db,
} as const;
export type EmbedTone = keyof typeof EMBED_TONES;

export const EMBED_LIMITS = { count: 10, total: 6000, title: 256, description: 4096, author: 256, footer: 2048 } as const;

export type DiscordEmbed = {
  color: number;
  title?: string;
  url?: string;
  description?: string;
  author?: { name: string; icon_url?: string };
  footer?: { text: string };
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  thumbnail?: { url: string };
  image?: { url: string };
  timestamp?: string;
};

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

export function botEmbed(input: {
  tone?: EmbedTone;
  title?: string;
  url?: string;
  description?: string;
  author?: { name: string; iconUrl?: string | null };
  footer?: string;
}): DiscordEmbed {
  const embed: DiscordEmbed = { color: EMBED_TONES[input.tone ?? 'brand'] };
  if (input.title) embed.title = clip(input.title, EMBED_LIMITS.title);
  if (input.url && /^https?:\/\//.test(input.url)) embed.url = input.url;
  if (input.description) embed.description = clip(input.description, EMBED_LIMITS.description);
  if (input.author?.name) {
    embed.author = {
      name: clip(input.author.name, EMBED_LIMITS.author),
      ...(input.author.iconUrl ? { icon_url: input.author.iconUrl } : {}),
    };
  }
  if (input.footer) embed.footer = { text: clip(input.footer, EMBED_LIMITS.footer) };
  return embed;
}

export type LinkButtons = Array<{ type: 1; components: Array<{ type: 2; style: 5; label: string; url: string }> }>;

/** One row of link buttons under a message; entries without an address are left out. */
export function linkButtons(links: ReadonlyArray<readonly [label: string, url: string | undefined]>): LinkButtons {
  const buttons = links.flatMap(([label, url]) => (url && /^https?:\/\/\S{1,500}$/.test(url)
    ? [{ type: 2 as const, style: 5 as const, label: label.slice(0, 80), url }] : [])).slice(0, 5);
  return buttons.length ? [{ type: 1, components: buttons }] : [];
}

/** Adds a button the bot answers, next to the links. */
export function withButton(rows: LinkButtons, label: string, customId: string) {
  const button = { type: 2 as const, style: 2 as const, label: label.slice(0, 80), custom_id: customId };
  const [row] = rows;
  return [{ type: 1 as const, components: [...(row?.components ?? []).slice(0, 4), button] }];
}

/** Text of a name players chose: no formatting, no mentions. */
export const plainName = (value: string) =>
  value.replace(/[\\`*_~|>[\]]/g, '\\$&').replace(/@(?=everyone|here)|<(?=[@#:])/g, '$&\u200b').trim();
