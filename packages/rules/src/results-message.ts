import { plainName } from './discord-embed.js';
/**
 * The results of a match drawn with the edition's message template: the text staff paste and what
 * the bot posts. Nothing unknown is shown.
 */
import type { MessageTemplate } from '@osutourney/contracts/message-templates';
import { EMBED_LIMITS, EMBED_TONES } from './discord-embed.js';
import {
  matchReport, type MatchReport, type MatchReportInput, type ReportRow, type ReportStaff, type StaffRole,
} from './match-report.js';
import { sampleValues } from './message-defaults.js';
import {
  DISCORD_MESSAGE_MAX, renderMessage, renderMessageText, resolveMessageTemplate, type MessageStyle,
  type RenderedMessage, type TemplateValues,
} from './message-templates.js';
import type { DraftSide } from './node-draft.js';
import type { TournamentLanguage } from './tournament-language.js';

export { DISCORD_MESSAGE_MAX };

export type ResultsMessageInput = MatchReportInput;

/** What the message shows besides the match itself. */
export type ResultsLook = {
  language?: TournamentLanguage;
  edition?: string;
  editionLogo?: string | null;
  editionBanner?: string | null;
  winnerLogo?: string | null;
  color?: string | null;
  scheduledAt?: Date | null;
};

const number = (value: number) => value.toLocaleString('en-US');

function tableLines(report: MatchReport, team: Record<DraftSide, string>): string[] {
  const label = { protect: 'protect', ban: 'ban', pick: 'pick', tiebreaker: 'TB' };
  const emoji = (side?: DraftSide) => {
    if (!side) return '⬛';
    return team[side];
  };
  const clean = (value: string) => value.replace(/`/g, '');
  const width = (values: string[]) => Math.max(0, ...values.map((value) => value.length));
  const scores = (row: ReportRow) => [
    row.red === undefined ? '' : number(row.red), row.blue === undefined ? '' : number(row.blue),
  ] as const;
  const actions = width(report.rows.map((row) => clean(label[row.action])));
  const slots = width(report.rows.map((row) => clean(row.slot)));
  const reds = width(report.rows.map((row) => scores(row)[0]));
  const blues = width(report.rows.map((row) => scores(row)[1]));
  const differences = width(report.rows.map((row) => (row.difference === undefined ? '' : `+${number(row.difference)}`)));

  return report.rows.map((row) => {
    const [red, blue] = scores(row);
    const parts = [`${emoji(row.side)} ${clean(label[row.action]).padEnd(actions)} ${clean(row.slot).padEnd(slots)}`];
    if (reds || blues) {
      parts.push(red && blue ? `${red.padStart(reds)} – ${blue.padStart(blues)}` : ' '.repeat(reds + blues + 3));
    }
    if (row.winner) {
      const difference = row.difference === undefined ? '' : `+${number(row.difference)}`;
      parts.push(`${emoji(row.winner)}${differences ? ` ${difference.padStart(differences)}` : ''}`);
    }
    if (row.running) parts.push(`${row.running.red}-${row.running.blue}`);
    return parts.join('  ').trimEnd();
  });
}

const ROLE_NAMES = (report: MatchReport, role: StaffRole) =>
  report.staff.filter((person) => person.role === role);

function valuesOf(
  report: MatchReport, template: MessageTemplate, look: ResultsLook, rows: string[],
): TemplateValues {
  const language = look.language ?? 'en';
  const auto = language === 'es' ? 'Árbitro automático' : 'Autoreferee';
  const team = { red: template.redEmoji ?? '', blue: template.blueEmoji ?? '' };
  const raw = (value: string) => ({ raw: value });
  const staffName = (person: ReportStaff) => person.name || (person.auto ? auto : '');
  const names = (people: ReportStaff[]) => people.map(staffName).filter(Boolean).join(', ');
  const [referee, ...otherReferees] = ROLE_NAMES(report, 'referee');
  const links = (label: string, urls: string[]) => raw(urls.map((url) => `[${label}](${url})`).join('\n'));
  return {
    title: report.title,
    stage: report.stage,
    matchNumber: report.number,
    matchLabel: report.number ? `${language === 'es' ? 'Partido' : 'Match'} ${report.number}` : '',
    home: report.names.red,
    away: report.names.blue,
    score: raw(report.score ? `\`${report.score.red} : ${report.score.blue}\`` : 'vs'),
    homeScore: report.score?.red,
    awayScore: report.score?.blue,
    bestOf: report.bestOf,
    winner: report.winner ? report.names[report.winner] : '',
    winnerEmoji: raw(report.winner ? team[report.winner] : ''),
    redEmoji: raw(team.red),
    blueEmoji: raw(team.blue),
    matchUrl: raw(report.url ?? ''),
    mpLink: raw(report.mpLink ?? ''),
    streams: links(language === 'es' ? 'Transmisión' : 'Stream', report.streams),
    vods: links('VOD', report.vods),
    table: raw(rows.length ? `\`\`\`\n${rows.join('\n')}\n\`\`\`` : ''),
    closestSlot: raw(report.closest?.slot.replace(/`/g, '') ?? ''),
    closestDifference: report.closest ? number(report.closest.difference) : '',
    topScore: raw(report.topScore
      ? `**${plainName(report.topScore.player)}** · ${number(report.topScore.score)}`
        + (report.topScore.slot ? ` (\`${report.topScore.slot.replace(/`/g, '')}\`)` : '')
      : ''),
    referee: referee ? staffName(referee) : '',
    refereeAvatar: raw(referee?.avatarUrl ?? ''),
    otherReferees: names(otherReferees),
    streamers: names(ROLE_NAMES(report, 'streamer')),
    casters: names(ROLE_NAMES(report, 'caster')),
    edition: look.edition ?? report.title,
    editionLogo: raw(look.editionLogo ?? ''),
    editionBanner: raw(look.editionBanner ?? ''),
    winnerLogo: raw(look.winnerLogo ?? ''),
    time: look.scheduledAt,
    timeRelative: look.scheduledAt,
  };
}

/** Draws with the whole table, dropping its first rows until `fits`. */
function fitting<Result>(
  report: MatchReport, template: MessageTemplate, look: ResultsLook,
  draw: (values: TemplateValues) => Result, fits: (result: Result) => boolean,
): Result {
  const rows = tableLines(report, { red: template.redEmoji ?? '', blue: template.blueEmoji ?? '' });
  let result = draw(valuesOf(report, template, look, rows));
  for (let skipped = 1; skipped <= rows.length && !fits(result); skipped += 1) {
    const kept = rows.slice(skipped);
    result = draw(valuesOf(report, template, look, kept.length ? ['…', ...kept] : []));
  }
  return result;
}

export function renderResultsText(report: MatchReport, custom?: MessageTemplate, look: ResultsLook = {}): string {
  const template = resolveMessageTemplate('match_results', look.language ?? 'en', custom);
  const text = fitting(
    report, template, look, (values) => renderMessageText(template, values),
    (drawn) => drawn.length <= DISCORD_MESSAGE_MAX,
  );
  return text.length > DISCORD_MESSAGE_MAX ? `${text.slice(0, DISCORD_MESSAGE_MAX - 1)}…` : text;
}

/** One embed: the referee heads it with their avatar, the rest of the staff are names. */
export function renderResultsMessage(
  report: MatchReport, custom?: MessageTemplate, look: ResultsLook = {},
): RenderedMessage {
  const template = resolveMessageTemplate('match_results', look.language ?? 'en', custom);
  const style: MessageStyle = { color: look.color, winnerColor: report.winner && EMBED_TONES[report.winner] };
  return fitting(
    report, template, look, (values) => renderMessage(template, values, style, look.scheduledAt),
    (message) => (message.embeds[0]?.description?.length ?? 0) < EMBED_LIMITS.description,
  );
}

export const resultsMessage = (
  input: ResultsMessageInput, custom?: MessageTemplate, language: TournamentLanguage = 'en',
) => renderResultsText(matchReport(input), custom, { language });

/** `mapOf` over the beatmaps of a mappool, in any of the shapes the API and local mode use. */
export function resultsMapLookup(beatmaps: ReadonlyArray<object>): NonNullable<ResultsMessageInput['mapOf']> {
  const rows = beatmaps.map((beatmap) => beatmap as Record<string, unknown>);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const idOf = (row: Record<string, unknown>) =>
    Number(row.osuBeatmapId ?? row.osu_beatmap_id ?? row.beatmapId ?? row.beatmap_id);
  return (entry) => {
    const row =
      rows.find((item) => entry.slot && text(item.slot) === entry.slot) ??
      rows.find((item) => entry.beatmap_id !== undefined && idOf(item) === entry.beatmap_id);
    return row ? { slot: text(row.slot) } : undefined;
  };
}

export const SAMPLE_MATCH: ResultsMessageInput = {
  title: 'Cup #2',
  stage: 'Quarterfinals',
  number: 6,
  home: 'Red team',
  away: 'Blue team',
  bestOf: 5,
  mpLink: 'https://osu.ppy.sh/community/matches/1',
  streams: ['https://twitch.tv/cup'],
  draft: {
    rules: {},
    phases: [
      { index: 0, type: 'protect', side: 'red', status: 'done' },
      { index: 1, type: 'ban', side: 'blue', status: 'done' },
      { index: 2, type: 'pick', side: 'red', status: 'done' },
      { index: 3, type: 'play', side: 'red', status: 'done' },
      { index: 4, type: 'pick', side: 'blue', status: 'done' },
      { index: 5, type: 'play', side: 'blue', status: 'done' },
      { index: 6, type: 'tiebreaker', side: 'red', status: 'done' },
    ],
    protects: [{ side: 'red', slot: 'NM1' }],
    bans: [{ side: 'blue', slot: 'HD2' }],
    picks: [{ side: 'red', slot: 'NM2' }, { side: 'blue', slot: 'HD1' }],
    score: { red: 3, blue: 1 },
    status: 'finished',
  },
  games: [
    { slot: 'NM2', red: 819_044, blue: 560_384 },
    { slot: 'HD1', red: 403_243, blue: 785_178 },
  ],
  staff: [{ role: 'referee', name: 'Referee' }],
};

/** Sample values of every message, the match ones included. */
export function previewValues(template: MessageTemplate, look: ResultsLook = {}): TemplateValues {
  const language = look.language ?? 'en';
  const report = matchReport(SAMPLE_MATCH);
  const rows = tableLines(report, { red: template.redEmoji ?? '🟥', blue: template.blueEmoji ?? '🟦' });
  return {
    ...valuesOf(report, template, look, rows),
    ...sampleValues(language),
    title: report.title,
    ...(look.edition ? { edition: look.edition } : {}),
    editionLogo: { raw: look.editionLogo ?? '' },
    editionBanner: { raw: look.editionBanner ?? '' },
  };
}
