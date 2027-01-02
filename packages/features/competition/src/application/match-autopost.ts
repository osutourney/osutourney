/**
 * What the bot posts about matches on its own: one card per match that is redrawn while it is
 * played and ends as the result, the stream going live, and who advances. Run on a timer, which is
 * also what debounces the edits: at most one per match and run, and only when the card changed.
 */
import { createHash } from 'node:crypto';
import { readAnnouncementState } from '@osutourney/contracts/match-announcement';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { discordChannel } from '@osutourney/rules/discord-setup';
import { editionMessage, editionTemplate } from '@osutourney/rules/edition-message';
import { LIVE_MATCH_STATUSES } from '@osutourney/rules/match-phase';
import { messageChannel } from '@osutourney/rules/message-channels';
import { readNodeDraft } from '@osutourney/rules/node-draft';
import type { AnnouncementData, AutopostPorts } from '../domain/match-announcement.js';
import {
  drawMatch, isOver, matchButtons, noticeValues, publishMatchAnnouncement, type AnnouncementPost,
} from './match-announcement.js';

/** A match that ended longer ago than this is old news. */
const NEWS_MS = 2 * 60 * 60_000;
const LOOK_BACK_MS = 6 * 60 * 60_000;

type Discord = { post(message: AnnouncementPost): Promise<string>; refusal(error: unknown): string | null };

/** The signal that a match is being played: its draft runs, maps were scored or its status says so. */
export function isBeingPlayed(data: AnnouncementData): boolean {
  if (isOver(data)) return false;
  const draft = readNodeDraft(data.match.result)?.status;
  return draft === 'drafting' || draft === 'playing' || data.games.length > 0
    || LIVE_MATCH_STATUSES.includes(data.match.status);
}

const SIDE_EMOJI: Record<string, string> = { red: '🟥', blue: '🟦' };

const target = (data: AnnouncementData, type: 'match_live' | 'bracket_advance' | 'bracket_champion') => {
  const channelId = discordChannel(data.edition.settings, messageChannel(type));
  return channelId && data.guildId ? { channelId, guildId: data.guildId } : null;
};

async function redrawCard(ports: AutopostPorts, discord: Discord, data: AnnouncementData, siteUrl: string) {
  const where = target(data, 'match_live');
  if (!where || editionTemplate('match_live', data.edition, data.tournament).enabled === false) return;
  const state = readAnnouncementState(data.match.result, 'match_results');
  // Staff already posted a result in its place.
  if (state?.messageId && !state.live) return;
  const drawing = await drawMatch(data, ports, siteUrl);
  const draftLines = drawing.report.rows.slice(-12).map((row) => {
    const emoji = SIDE_EMOJI[row.side ?? ''] ?? '⬛';
    return `${emoji} ${row.action} \`${row.slot.replace(/`/g, '')}\``;
  }).join('\n');
  const score = drawing.report.score;
  const message = editionMessage('match_live', data.edition, data.tournament, {
    ...noticeValues(drawing),
    score: { raw: score ? `\`${score.red} : ${score.blue}\`` : '' },
    draftLines: { raw: draftLines },
  });
  if (!message) return;
  const components = matchButtons(drawing);
  const hash = createHash('sha1').update(JSON.stringify([message, components])).digest('hex');
  if (state?.hash === hash) return;
  const next = { ...state, live: true, hash, channelId: where.channelId };
  try {
    const messageId = await discord.post({
      ...message, ...where, components,
      messageId: state?.channelId === where.channelId ? state.messageId : undefined,
    });
    await ports.saveState(data.match.id, 'match_results', {
      ...next, status: 'sent', messageId, sentAt: new Date().toISOString(), error: undefined,
    });
  } catch (error) {
    const refused = discord.refusal(error);
    if (!refused) throw error;
    // Kept with its hash, so it is not asked again until the card changes.
    await ports.saveState(data.match.id, 'match_results', { ...next, status: 'failed', error: refused });
  }
}

async function closeCard(ports: AutopostPorts, discord: Discord, data: AnnouncementData, siteUrl: string) {
  const state = readAnnouncementState(data.match.result, 'match_results');
  if (!state?.live) return;
  if (editionTemplate('match_results', data.edition, data.tournament).enabled === false) {
    await ports.saveState(data.match.id, 'match_results', { ...state, live: false });
    return;
  }
  await publishMatchAnnouncement(ports, discord, data.match.id, 'match_results', siteUrl);
}

async function announceStream(ports: AutopostPorts, discord: Discord, data: AnnouncementData, siteUrl: string) {
  if (!readMatchMeta(data.match.result).streamUrls?.length) return;
  if (readAnnouncementState(data.match.result, 'stream_started')) return;
  if (!discordChannel(data.edition.settings, messageChannel('stream_started'))) return;
  if (editionTemplate('stream_started', data.edition, data.tournament).enabled === false) return;
  await publishMatchAnnouncement(ports, discord, data.match.id, 'stream_started', siteUrl);
}

async function announceAdvance(ports: AutopostPorts, discord: Discord, data: AnnouncementData, siteUrl: string) {
  const { bracket, match } = data;
  if (!bracket || !match.winner_team_id || readAnnouncementState(match.result, 'bracket')) return;
  const type = bracket.final ? 'bracket_champion' : 'bracket_advance';
  const where = target(data, type);
  if (!where || (type === 'bracket_advance' && !bracket.nextStage)) return;
  if (editionTemplate(type, data.edition, data.tournament).enabled === false) return;
  const drawing = await drawMatch(data, ports, siteUrl);
  const score = drawing.report.score;
  const message = editionMessage(type, data.edition, data.tournament, {
    ...noticeValues(drawing),
    team: match.winner_team_id === match.home_team_id ? data.home : data.away,
    nextStage: bracket.nextStage,
    score: { raw: score ? `\`${score.red} : ${score.blue}\`` : '' },
  });
  if (!message) return;
  const now = new Date().toISOString();
  try {
    const messageId = await discord.post({ ...message, ...where, components: matchButtons(drawing) });
    await ports.saveState(match.id, 'bracket', { status: 'sent', channelId: where.channelId, messageId, sentAt: now });
  } catch (error) {
    const refused = discord.refusal(error);
    if (!refused) throw error;
    await ports.saveState(match.id, 'bracket', { status: 'failed', error: refused });
  }
}

async function autopost(
  ports: AutopostPorts, discord: Discord, data: AnnouncementData, siteUrl: string, now: Date,
) {
  if (data.edition.status === 'draft' || !data.home || !data.away) return;
  if (isBeingPlayed(data)) {
    await redrawCard(ports, discord, data, siteUrl);
    await announceStream(ports, discord, data, siteUrl);
    return;
  }
  if (!isOver(data) || data.match.status === 'cancelled') return;
  await closeCard(ports, discord, data, siteUrl);
  if (data.match.endedAt && now.getTime() - data.match.endedAt.getTime() < NEWS_MS) {
    await announceAdvance(ports, discord, data, siteUrl);
  }
}

/** One match failing never holds back the rest; the failures are returned to be logged. */
export async function sweepMatchPosts(
  ports: AutopostPorts, discord: Discord, siteUrl: string, now = new Date(),
) {
  const failed: Array<{ matchId: number; error: string }> = [];
  for (const matchId of await ports.recentMatches(new Date(now.getTime() - LOOK_BACK_MS))) {
    try {
      const data = await ports.read(matchId);
      if (data) await autopost(ports, discord, data, siteUrl, now);
    } catch (error) {
      failed.push({ matchId, error: String(error) });
    }
  }
  return failed;
}
