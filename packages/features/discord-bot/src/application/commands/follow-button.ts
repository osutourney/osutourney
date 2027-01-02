/** "Remind me" under a match message: follows the match for whoever pressed. */
import type { TournamentLanguage } from '@osutourney/rules/tournament-language';
import { BOT_TEXTS } from '../../domain/replies.js';
import type { BotFollows } from '../../sources.js';
import type { DiscordInteraction } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

const EPHEMERAL = 64;
const REPLY = 4;

export async function answerFollowButton(
  input: DiscordInteraction, matchId: number,
  deps: { follows: BotFollows; access: BotAccess }, language: TournamentLanguage,
) {
  const text = BOT_TEXTS[language].remind;
  const user = await deps.access.linkedUser(input);
  if (user) await deps.follows.follow(user.id, { type: 'match', id: matchId });
  return { type: REPLY, data: { content: user ? text.done : text.linkFirst, flags: EPHEMERAL, allowed_mentions: { parse: [] } } };
}
