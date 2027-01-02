/** The notices staff send about a match: as the text they paste and as what the bot posts. */
import type { AuditWriter } from '@osutourney/audit';
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import { asRecord } from '@osutourney/contracts/json';
import {
  followMatchButtonId, MATCH_NOTICES, readAnnouncementState, type AnnouncementBlock, type MatchAnnouncementView, type MatchNotice,
} from '@osutourney/contracts/match-announcement';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { readMessageTemplates } from '@osutourney/contracts/message-templates';
import { DomainError } from '@osutourney/domain-kit';
import { linkButtons, withButton } from '@osutourney/rules/discord-embed';
import { discordChannel } from '@osutourney/rules/discord-setup';
import { matchReport, type MatchReport, type ReportGame, type ReportStaff } from '@osutourney/rules/match-report';
import {
  renderMessage, renderMessageText, resolveMessageTemplate, type RenderedMessage, type TemplateValues,
} from '@osutourney/rules/message-templates';
import { readNodeDraft } from '@osutourney/rules/node-draft';
import { mpLinkFor } from '@osutourney/rules/referee-helpers';
import { renderResultsMessage, renderResultsText, type ResultsLook } from '@osutourney/rules/results-message';
import { noticeLanguage, type TournamentLanguage } from '@osutourney/rules/tournament-language';
import type { AnnouncementData, AnnouncementPorts } from '../domain/match-announcement.js';

/** Asking again sooner than this is a double click. */
const COOLDOWN_MS = 60_000;

export const isOver = (data: AnnouncementData) => ['completed', 'finished', 'forfeit', 'cancelled'].includes(data.match.status);

const numberOf = (data: AnnouncementData) => [
  asRecord(data.match.result).match_index, asRecord(data.lobby?.settings).match_index, data.nodeIndex,
].map(Number).find((value) => Number.isInteger(value) && value > 0);

/** Home plays red. */
function gamesOf(data: AnnouncementData): ReportGame[] {
  const games = new Map<number, ReportGame>();
  for (const row of [...data.games].sort((a, b) => a.index - b.index)) {
    const game = games.get(row.index) ?? { beatmapId: row.beatmap_id ?? undefined, slot: row.slot ?? undefined };
    if (row.team_id === data.match.home_team_id) game.red = row.score;
    if (row.team_id === data.match.away_team_id) game.blue = row.score;
    games.set(row.index, game);
  }
  return [...games.values()];
}

async function staffOf(data: AnnouncementData, ports: AnnouncementPorts): Promise<ReportStaff[]> {
  const people = await Promise.all(data.staff.map(async ({ role, user }): Promise<ReportStaff> => {
    const discord = user.discordId ? await ports.profile(user.discordId) : null;
    return { role, name: discord?.name ?? user.username, avatarUrl: discord?.avatarUrl ?? user.avatarUrl };
  }));
  const refereed = people.some((person) => person.role === 'referee');
  if (refereed || readNodeDraft(data.match.result)?.mode !== 'auto') return people;
  const bot = await ports.botProfile();
  return [{ role: 'referee', auto: true, name: bot?.name, avatarUrl: bot?.avatarUrl }, ...people];
}

type Drawing = { data: AnnouncementData; report: MatchReport; look: ResultsLook & { language: TournamentLanguage } };

export async function drawMatch(data: AnnouncementData, ports: AnnouncementPorts, siteUrl: string): Promise<Drawing> {
  const result = asRecord(data.match.result);
  const meta = readMatchMeta(data.match.result);
  const mpId = data.lobby?.externalId;
  const language = noticeLanguage(data.tournament.settings);
  const brand = {
    status: data.edition.status, editionSettings: data.edition.settings, tournament: data.tournament,
  };
  const media = resolveEditionBrandMedia(brand);
  const homeWins = Number(result.home_score);
  const awayWins = Number(result.away_score);
  const recorded = Number.isFinite(homeWins) && Number.isFinite(awayWins) && homeWins + awayWins > 0
    ? { red: homeWins, blue: awayWins }
    : undefined;
  const completed = ['completed', 'finished', 'forfeit'].includes(data.match.status);
  const pool = new Map(data.pool.map((row) => [row.id, row.slot ?? undefined]));
  const draft = readNodeDraft(data.match.result);
  const title = data.edition.shortName || `${data.tournament.shortName} ${data.edition.name}`;
  const report = matchReport({
    title,
    stage: data.roundName ?? undefined,
    number: numberOf(data),
    home: data.home ?? '',
    away: data.away ?? '',
    score: draft?.score ?? recorded,
    finished: completed || undefined,
    bestOf: data.match.bestOf ?? undefined,
    url: `${siteUrl.replace(/\/+$/, '')}/${language}/tournaments/${data.tournament.id}`
      + `/editions/${data.edition.id}/matches/${data.match.id}`,
    mpLink: mpId ? mpLinkFor(mpId) : undefined,
    streams: meta.streamUrls,
    vods: meta.vodUrls,
    draft,
    mapOf: ({ beatmap_id }) => ({ slot: beatmap_id === undefined ? undefined : pool.get(beatmap_id) }),
    games: gamesOf(data),
    staff: await staffOf(data, ports),
    topScore: data.topScore ? { ...data.topScore, slot: data.topScore.slot ?? undefined } : undefined,
  });
  return {
    data,
    report,
    look: {
      language,
      edition: title,
      editionLogo: media.icon,
      editionBanner: media.banner,
      color: resolveEditionBrandColor(brand),
      scheduledAt: data.match.scheduledAt ?? data.lobby?.scheduledAt,
    },
  };
}

export function noticeValues({ report, look, data }: Drawing): TemplateValues {
  const raw = (value: string | null | undefined) => ({ raw: value ?? '' });
  const referee = report.staff.find((person) => person.role === 'referee');
  return {
    edition: look.edition,
    editionLogo: raw(look.editionLogo),
    editionBanner: raw(look.editionBanner),
    matchup: `${report.names.red} vs ${report.names.blue}`,
    home: report.names.red,
    away: report.names.blue,
    stage: report.stage,
    matchLabel: report.number ? `${look.language === 'es' ? 'Partido' : 'Match'} ${report.number}` : '',
    time: look.scheduledAt,
    timeRelative: look.scheduledAt,
    url: raw(report.url),
    mpLink: raw(report.mpLink),
    streamUrl: raw(report.streams.at(-1)),
    referee: referee?.name,
    players: raw(data.playerDiscordIds.map((id) => `<@${id}>`).join(' ')),
  };
}

const LABELS = {
  en: { stream: 'Watch stream', match: 'Match page', mp: 'osu! match', remind: 'Remind me' },
  es: { stream: 'Ver transmisión', match: 'Ver el partido', mp: 'Partida de osu!', remind: 'Avisarme' },
} as const;

/** A match that is not over can also be followed from the message. */
export function matchButtons({ report, look, data }: Drawing) {
  const links = linkButtons([
    [LABELS[look.language].stream, report.streams.at(-1)],
    [LABELS[look.language].match, report.url],
    [LABELS[look.language].mp, report.mpLink],
  ]);
  return isOver(data) ? links : withButton(links, LABELS[look.language].remind, followMatchButtonId(data.match.id));
}

type NoticeKind = {
  /** Key of the channel in the edition's Discord setup. */
  channel: string;
  /** Posting again edits the message instead of adding one. */
  edits: boolean;
  blocked?(data: AnnouncementData): AnnouncementBlock | null;
  text(drawing: Drawing): string;
  message(drawing: Drawing): RenderedMessage;
};

const templateOf = ({ data, look }: Drawing, notice: MatchNotice) =>
  resolveMessageTemplate(notice, look.language, readMessageTemplates(data.edition.settings)[notice]);

const plainNotice = (notice: MatchNotice) => ({
  text: (drawing: Drawing) => renderMessageText(templateOf(drawing, notice), noticeValues(drawing)),
  message: (drawing: Drawing) => renderMessage(
    templateOf(drawing, notice), noticeValues(drawing), { color: drawing.look.color }, drawing.look.scheduledAt,
  ),
});

/** A new notice is a new entry here and a template in the rules. */
const NOTICES: Record<MatchNotice, NoticeKind> = {
  match_results: {
    channel: 'results',
    edits: true,
    text: ({ report, data, look }) => renderResultsText(report, readMessageTemplates(data.edition.settings).match_results, look),
    message: ({ report, data, look }) => renderResultsMessage(report, readMessageTemplates(data.edition.settings).match_results, look),
  },
  match_ping: {
    channel: 'match_pings',
    edits: false,
    ...plainNotice('match_ping'),
    // The one message that pings players, on purpose.
    message: (drawing) => {
      const message = plainNotice('match_ping').message(drawing);
      const users = drawing.data.playerDiscordIds.slice(0, 100);
      return { ...message, allowed_mentions: { ...message.allowed_mentions, users } };
    },
  },
  stream_started: {
    channel: 'streams',
    edits: true,
    blocked: (data) => (readMatchMeta(data.match.result).streamUrls?.length ? null : 'no_stream'),
    ...plainNotice('stream_started'),
  },
};

const hasBothTeams = (data: AnnouncementData) => Boolean(data.home && data.away);

function blockOf(data: AnnouncementData, notice: MatchNotice, botConfigured: boolean): AnnouncementBlock | null {
  if (!hasBothTeams(data)) return 'no_teams';
  if (readMessageTemplates(data.edition.settings)[notice]?.enabled === false) return 'disabled';
  const own = NOTICES[notice].blocked?.(data);
  if (own) return own;
  if (!botConfigured) return 'no_bot';
  if (!data.guildId) return 'no_server';
  return discordChannel(data.edition.settings, NOTICES[notice].channel) ? null : 'no_channel';
}

async function readOrFail(ports: AnnouncementPorts, matchId: number) {
  const data = await ports.read(matchId);
  if (!data) throw DomainError.notFound('Match not found');
  return data;
}

export async function getMatchAnnouncements(
  ports: AnnouncementPorts, matchId: number, options: { siteUrl: string; botConfigured: boolean },
): Promise<MatchAnnouncementView[]> {
  const data = await readOrFail(ports, matchId);
  const drawing = await drawMatch(data, ports, options.siteUrl);
  return MATCH_NOTICES.map((notice) => ({
    notice,
    text: hasBothTeams(data) ? NOTICES[notice].text(drawing) : '',
    blocked: blockOf(data, notice, options.botConfigured),
    state: readAnnouncementState(data.match.result, notice),
  }));
}

/** Marks the notice as queued; `enqueue` records the event the worker acts on. */
export async function requestMatchAnnouncement(
  ports: AnnouncementPorts,
  effects: { audit: AuditWriter; enqueue(matchId: number, notice: MatchNotice): Promise<unknown> },
  matchId: number,
  notice: MatchNotice,
  options: { botConfigured: boolean; actorId?: string },
) {
  const data = await readOrFail(ports, matchId);
  const blocked = blockOf(data, notice, options.botConfigured);
  if (blocked) throw DomainError.invalid(`The notice cannot be posted: ${blocked}`, blocked.toUpperCase());
  const previous = readAnnouncementState(data.match.result, notice);
  if (previous?.requestedAt && previous.status !== 'failed'
    && Date.now() - Date.parse(previous.requestedAt) < COOLDOWN_MS) {
    throw DomainError.invalid('This was just sent: wait a minute', 'ANNOUNCEMENT_COOLDOWN');
  }
  const state = { ...previous, status: 'queued' as const, requestedAt: new Date().toISOString(), error: undefined };
  await ports.saveState(matchId, notice, state);
  await effects.enqueue(matchId, notice);
  await effects.audit({
    actor_id: options.actorId,
    action: 'match.announcement_requested',
    entityType: 'match',
    entityId: String(matchId),
    after: { match_id: matchId, edition_id: data.match.edition_id, notice },
    metadata: { room: `match:${matchId}`, edition_id: data.match.edition_id },
  });
  return state;
}

export type AnnouncementPost = RenderedMessage & {
  guildId: string;
  channelId: string;
  /** The earlier message of the match in that channel, to edit. */
  messageId?: string;
};

/**
 * Posts, or edits, a notice. `refusal` names an error retrying cannot fix; any other one is
 * recorded and thrown so the job runs again.
 */
export async function publishMatchAnnouncement(
  ports: AnnouncementPorts,
  discord: { post(message: AnnouncementPost): Promise<string>; refusal(error: unknown): string | null },
  matchId: number,
  notice: MatchNotice,
  siteUrl: string,
): Promise<void> {
  const data = await ports.read(matchId);
  if (!data) return;
  const previous = readAnnouncementState(data.match.result, notice);
  const kind = NOTICES[notice];
  const channelId = discordChannel(data.edition.settings, kind.channel);
  const blocked = blockOf(data, notice, true);
  if (blocked || !channelId || !data.guildId) {
    await ports.saveState(matchId, notice, { ...previous, status: 'failed', error: blocked ?? 'no_channel', live: false });
    return;
  }
  const drawing = await drawMatch(data, ports, siteUrl);
  const message = kind.message(drawing);
  try {
    const messageId = await discord.post({
      ...message,
      components: matchButtons(drawing),
      guildId: data.guildId,
      channelId,
      messageId: kind.edits && previous?.channelId === channelId ? previous.messageId : undefined,
    });
    await ports.saveState(matchId, notice, {
      status: 'sent', channelId, messageId, sentAt: new Date().toISOString(), requestedAt: previous?.requestedAt,
    });
  } catch (error) {
    const refused = discord.refusal(error);
    await ports.saveState(matchId, notice, {
      ...previous, status: 'failed', error: refused ?? (error instanceof Error ? error.message : String(error)),
      // A refusal is final; anything else leaves a live card to be closed by the retry.
      ...(refused ? { live: false } : {}),
    });
    if (!refused) throw error;
  }
}
