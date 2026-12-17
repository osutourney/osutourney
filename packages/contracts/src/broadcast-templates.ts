import { z } from 'zod';

/**
 * Editable paste templates for referee broadcast helpers (stream title, Discord
 * announcement, starting-soon). Stored on edition `match_rules.broadcast`,
 * round `settings.broadcast`, lobby `settings.broadcast`, and optionally
 * `matches.result.broadcast`. Absent / empty fields inherit from the next level.
 */
export const broadcastTemplatesSchema = z
  .object({
    streamTitle: z.string().max(500).optional(),
    announcement: z.string().max(2000).optional(),
    startingSoon: z.string().max(1000).optional(),
  })
  .partial();

export type BroadcastTemplates = z.infer<typeof broadcastTemplatesSchema>;

/** Built-in Spodai-shaped defaults when no custom template is stored. */
export const DEFAULT_BROADCAST_TEMPLATES = {
  streamTitle: '{tournament} | {stage}\n{event}: ({home}) vs ({away})',
  announcement:
    'Currently livestreaming match from {roundLabel}\n**{home} vs {away}**\nWhen: {when}\n{streamUrl}',
  startingSoon: ':bell: {streamTitleBody} is {whenLabel}.',
} as const;

const TEMPLATE_KEYS = ['streamTitle', 'announcement', 'startingSoon'] as const;

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

/** `#3 TeamName` when seed is a positive int; otherwise the plain name. */
export function formatBroadcastSide(name: string, seed?: number | null): string {
  const label = clean(name);
  if (typeof seed === 'number' && Number.isFinite(seed) && seed > 0) {
    return `#${Math.floor(seed)} ${label}`;
  }
  return label;
}

/** Reads a broadcast object; invalid shapes become `{}`. */
export function readBroadcastTemplates(value: unknown): BroadcastTemplates {
  const parsed = broadcastTemplatesSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/**
 * Resolves broadcast templates. Later sources win per non-empty field.
 * Pass match → lobby → round → edition (most specific first) or the reverse
 * with later-wins — this helper always treats **later** as more specific.
 */
export function resolveBroadcastTemplates(...sources: unknown[]): BroadcastTemplates {
  const out: BroadcastTemplates = {};
  for (const source of sources) {
    if (source == null || typeof source !== 'object' || Array.isArray(source)) continue;
    const record = source as Record<string, unknown>;
    const nested = record.broadcast;
    const raw = readBroadcastTemplates(
      nested && typeof nested === 'object' && !Array.isArray(nested) ? nested : record,
    );
    for (const key of TEMPLATE_KEYS) {
      const next = raw[key]?.trim();
      if (next) out[key] = next;
    }
  }
  return out;
}

/** Simple `{token}` replacement with cleanup of empty optional segments. */
export function renderBroadcastTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  let out = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => vars[key] ?? '');
  out = out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    // `{event}: …` with empty event → drop the orphan colon
    .replace(/(^|\n):\s*/g, '$1')
    .replace(/[ \t]*\|[ \t]*\|/g, ' |')
    .replace(/^[ \t]*\|[ \t]*/gm, '')
    .replace(/[ \t]*\|[ \t]*$/gm, '')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]{2,}/g, ' ');
  return out
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line !== ':' && line !== '|')
    .join('\n')
    .trim();
}

export type BroadcastTemplateVars = {
  tournament: string;
  stage?: string;
  event?: string;
  /** Display side labels (already include `#seed` when present). */
  home: string;
  away: string;
  homeName?: string;
  awayName?: string;
  homeSeed?: string;
  awaySeed?: string;
  streamUrl?: string;
  when?: string;
};

/** Shared token map for stream / announcement / starting-soon templates. */
export function broadcastTemplateVars(input: BroadcastTemplateVars): Record<string, string> {
  const tournament = clean(input.tournament);
  const stage = input.stage ? clean(input.stage) : '';
  const event = input.event ? clean(input.event) : '';
  const home = clean(input.home);
  const away = clean(input.away);
  const roundLabel = stage
    ? `round ${stage}${event ? ` (${event})` : ''}`
    : event || tournament;
  const head = [tournament, stage].filter(Boolean).join(' | ');
  const matchLine = event ? `${event}: (${home}) vs (${away})` : `(${home}) vs (${away})`;
  return {
    tournament,
    stage,
    event,
    home,
    away,
    homeName: input.homeName ? clean(input.homeName) : home,
    awayName: input.awayName ? clean(input.awayName) : away,
    homeSeed: input.homeSeed ?? '',
    awaySeed: input.awaySeed ?? '',
    streamUrl: input.streamUrl ? clean(input.streamUrl) : '',
    when: input.when ? clean(input.when) : '',
    roundLabel,
    head,
    matchLine,
  };
}
