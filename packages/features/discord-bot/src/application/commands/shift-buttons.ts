/** The buttons of the notices to staff. */
import { parseShiftButtonId } from '@osutourney/contracts/staff-notices';
import type { TournamentLanguage } from '@osutourney/rules/tournament-language';
import { BOT_TEXTS } from '../../domain/replies.js';
import type { BotShifts } from '../../sources.js';
import type { BotCapability, DiscordBotActions } from '../actions.js';
import type { DiscordInteraction } from '../bot-support.js';
import type { BotAccess } from './bot-access.js';

const EPHEMERAL = 64;
const REPLY = 4;
const UPDATE_MESSAGE = 7;

const CAPABILITY: Record<string, BotCapability> = {
  referee: 'joinLobbyAsReferee', streamer: 'joinLobbyAsStreamer', caster: 'joinLobbyAsCaster',
};

/** Only whoever pressed sees it; the message with the buttons stays for the rest. */
const whisper = (content: string) => ({ type: REPLY, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });

export async function answerShiftButton(
  input: DiscordInteraction,
  deps: { shifts: BotShifts; access: BotAccess; actions: DiscordBotActions },
  language: TournamentLanguage,
) {
  const text = BOT_TEXTS[language].shift;
  const button = parseShiftButtonId(input.data?.custom_id ?? '');
  if (!button) return whisper(text.gone);
  const { action, shiftId } = button;
  const user = await deps.access.linkedUser(input);
  if (!user) return whisper(text.linkFirst);

  if (action === 'take') {
    const info = await deps.shifts.info(shiftId);
    if (!info) return whisper(text.gone);
    const capability = CAPABILITY[info.role];
    if (!capability || !await deps.actions.hasCapability(info.editionId, user.id, capability)) return whisper(text.noPermission);
  }
  const { result } = action === 'take'
    ? await deps.shifts.take(shiftId, user.id)
    : await deps.shifts.answer(shiftId, user.id, action === 'yes');
  if (result === 'gone') return whisper(text.gone);
  const pressed = input.member?.user?.id ?? input.user?.id;
  return {
    type: UPDATE_MESSAGE,
    data: {
      content: result === 'taken' ? text.taken(`<@${pressed}>`) : text[result],
      embeds: [],
      components: [],
      allowed_mentions: { parse: [] },
    },
  };
}
