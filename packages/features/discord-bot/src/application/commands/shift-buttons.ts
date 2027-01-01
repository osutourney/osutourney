/** The buttons of the notices to staff: `shift:yes|no|take:<id>`. */
import type { TournamentLanguage } from '@osutourney/rules/tournament-language';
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

const TEXTS = {
  en: {
    confirmed: 'Confirmed, thanks.',
    released: 'You are off this match. We will look for someone else.',
    taken: (user: string) => `${user} took it.`,
    gone: 'This is no longer open.',
    linkFirst: 'Link your Discord account on OsuTourney first.',
    noPermission: 'You do not have that staff role in this edition.',
  },
  es: {
    confirmed: 'Confirmado, gracias.',
    released: 'Ya no estás en este partido. Buscaremos a alguien más.',
    taken: (user: string) => `Lo tomó ${user}.`,
    gone: 'Esto ya no está disponible.',
    linkFirst: 'Primero vincula tu cuenta de Discord en OsuTourney.',
    noPermission: 'No tienes ese cargo de staff en esta edición.',
  },
};

/** Only whoever pressed sees it; the message with the buttons stays for the rest. */
const whisper = (content: string) => ({ type: REPLY, data: { content, flags: EPHEMERAL } });

export async function answerShiftButton(
  input: DiscordInteraction,
  deps: { shifts: BotShifts; access: BotAccess; actions: DiscordBotActions },
  language: TournamentLanguage,
) {
  const text = TEXTS[language];
  const [, action, id] = /^shift:(yes|no|take):(\d+)$/.exec(input.data?.custom_id ?? '') ?? [];
  if (!action || !id) return whisper(text.gone);
  const user = await deps.access.linkedUser(input);
  if (!user) return whisper(text.linkFirst);

  const shiftId = Number(id);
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
