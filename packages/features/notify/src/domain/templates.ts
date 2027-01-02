/**
 * Maps a queued notice to the message template of its type and the values that fill it. The layout
 * and wording live in the templates (`@osutourney/rules`), which an edition may restyle.
 */
import type { MessageTemplates, MessageType } from '@osutourney/contracts/message-templates';
import { type NotificationTemplateKind } from '@osutourney/contracts/platform-features';
import { shiftButtonId, staffShiftNoticeVarsSchema, type ShiftButtonAction } from '@osutourney/contracts/staff-notices';
import { botEmbed, type EmbedTone } from '@osutourney/rules/discord-embed';
import {
  renderMessage, resolveMessageTemplate, type TemplateValues,
} from '@osutourney/rules/message-templates';
import { editionStatusLabel, type TournamentLanguage } from '@osutourney/rules/tournament-language';

type Vars = Record<string, unknown>;

/** What an edition brings to its messages. */
export type MessageLook = {
  templates?: MessageTemplates;
  color?: string | null;
  logo?: string | null;
  banner?: string | null;
  /** The server of the edition: its id is also the everyone role, which is never pinged. */
  guildId?: string | null;
};

const str = (vars: Vars, key: string, fallback = '') => {
  const value = vars[key];
  return typeof value === 'string' ? value : fallback;
};

const TEXTS = {
  en: {
    edition: 'Edition', team: 'team', someone: 'someone', updated: 'updated', soon: 'soon', tbd: 'TBD', match: 'match',
    roles: { referee: 'referee', streamer: 'streamer', caster: 'commentator' } as Record<string, string>,
    staff: 'Staff', player: 'Player', accepted: 'accepted', rejected: 'rejected',
    billingRenew: (guild: string) => `Your OsuTourney Pro for guild \`${guild}\` ends {{time}}. Renew to keep auto-referee and Pro features.`,
    billingGrace: (guild: string) => `Your OsuTourney Pro for guild \`${guild}\` is in a short grace period until {{time}}. Renew now to avoid losing Pro.`,
    billingExpired: (guild: string) => `OsuTourney Pro for guild \`${guild}\` has expired. Purchase more prepaid months to restore Pro features.`,
    screeningReady: (edition: string) => `**${edition}** — screening results are ready.`,
    canGo: 'I can', cannotGo: 'I can’t', takeIt: 'Take it',
    other: (kind: string) => `Notification: ${kind}`,
  },
  es: {
    edition: 'Edición', team: 'equipo', someone: 'alguien', updated: 'actualizada', soon: 'pronto', tbd: 'por definir', match: 'el match',
    roles: { referee: 'árbitro', streamer: 'streamer', caster: 'comentarista' } as Record<string, string>,
    staff: 'staff', player: 'jugadores', accepted: 'aceptada', rejected: 'rechazada',
    billingRenew: (guild: string) => `Tu OsuTourney Pro del servidor \`${guild}\` termina {{time}}. Renuévalo para conservar el árbitro automático y las funciones Pro.`,
    billingGrace: (guild: string) => `Tu OsuTourney Pro del servidor \`${guild}\` está en un breve periodo de gracia hasta {{time}}. Renueva ahora para no perder Pro.`,
    billingExpired: (guild: string) => `El OsuTourney Pro del servidor \`${guild}\` venció. Compra más meses prepagados para recuperar las funciones Pro.`,
    screeningReady: (edition: string) => `**${edition}** — los resultados del screening están listos.`,
    canGo: 'Sí puedo', cannotGo: 'No puedo', takeIt: 'Tomar',
    other: (kind: string) => `Notificación: ${kind}`,
  },
};
type Texts = (typeof TEXTS)['en'];

const raw = (value: string) => ({ raw: value });

/** An ISO date becomes a Discord timestamp; anything else was already written by the caller, in UTC. */
function moment(value: string): Date | { raw: string } | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(date.getTime()) ? date : raw(`${value} UTC`);
}

const times = (value: Date | { raw: string } | undefined) => ({ time: value, timeRelative: value });

const epoch = (value: unknown) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : undefined;
};

type Mapped = { type: MessageType; values: TemplateValues };
type Mapper = (vars: Vars, text: Texts, language: TournamentLanguage) => Mapped | null;

const team = (type: 'team_invite' | 'team_member_added' | 'team_member_verify', urlKey: string): Mapper =>
  (vars, text) => ({ type, values: { team: str(vars, 'teamName', text.team), url: raw(str(vars, urlKey)) } });

const FOLLOW_EVENTS = ['scheduled', 'rescheduled', 'unscheduled', 'cancelled', 'reminder', 'started', 'result'] as const;

/** A new customizable notice is a new entry here and a template in the rules. */
const MAPPERS: Partial<Record<NotificationTemplateKind, Mapper>> = {
  staff_apply: (vars, text) => ({
    type: 'staff_apply',
    values: { name: str(vars, 'name', str(vars, 'staffName', str(vars, 'playerName', text.someone))) },
  }),
  staff_decision: (vars, text) => ({
    type: 'staff_decision',
    values: { decision: vars.accepted === true || vars.accepted === 'true' ? text.accepted : text.rejected },
  }),
  team_invite: team('team_invite', 'inviteUrl'),
  team_member_added: team('team_member_added', 'inviteUrl'),
  team_member_verify: team('team_member_verify', 'verifyUrl'),
  edition_survey: (vars) => ({ type: 'edition_survey', values: { url: raw(str(vars, 'surveyUrl')) } }),
  vod_reminder: (vars, text) => ({
    type: 'vod_reminder', values: { matchup: str(vars, 'matchup', text.match), url: raw(str(vars, 'url')) },
  }),
  follow_update: (vars, text) => {
    const event = FOLLOW_EVENTS.find((item) => item === vars.event);
    if (!event) return null;
    // Nothing is known about a deleted item, so the cancellation does not name it.
    const matchup = str(vars, 'matchup', event === 'cancelled' ? '' : text.match);
    return { type: `follow_${event}`, values: { matchup, url: raw(str(vars, 'url')), ...times(epoch(vars.at)) } };
  },
  registrations_closed: (vars, text) => ({
    type: 'registrations_closed', values: { audience: str(vars, 'kind') === 'staff' ? text.staff : text.player },
  }),
  lifecycle: (vars, text, language) => ({
    type: 'lifecycle',
    values: { status: str(vars, 'statusLabel', editionStatusLabel(str(vars, 'status', text.updated), language)) },
  }),
  scores_locked: (vars) => ({ type: 'scores_locked', values: { lobby: str(vars, 'lobbyIndex') } }),
  lobby_reminder: (vars, text) => ({
    type: 'lobby_reminder',
    values: {
      matchup: str(vars, 'matchup', text.match), minutes: str(vars, 'minutes', '15'),
      lobby: str(vars, 'lobbyIndex'), ...times(moment(str(vars, 'when'))),
    },
  }),
  lobby_reschedule: (vars, text) => ({
    type: 'lobby_reschedule',
    values: { matchup: str(vars, 'matchup', text.match), ...times(moment(str(vars, 'when')) ?? raw(text.tbd)) },
  }),
  rounds_omitted: (vars) => ({
    type: 'rounds_omitted',
    values: { rounds: Array.isArray(vars.roundLabels) ? vars.roundLabels.map(String).join(', ') : str(vars, 'rounds') },
  }),
  staff_shift: (vars, text) => {
    const parsed = staffShiftNoticeVarsSchema.safeParse(vars);
    if (!parsed.success) return null;
    const shift = parsed.data;
    return {
      type: `staff_shift_${shift.event}`,
      values: {
        matchup: shift.matchup, edition: shift.editionName, role: text.roles[shift.role] ?? shift.role,
        who: shift.who ?? text.someone, ...times(epoch(shift.at) ?? raw(text.tbd)),
      },
    };
  },
};

/** Attendance and vacancy notices are answered with buttons. */
function shiftButtons(vars: Vars, text: Texts) {
  const parsed = staffShiftNoticeVarsSchema.safeParse(vars);
  if (!parsed.success) return {};
  const { event, shiftId } = parsed.data;
  const button = (label: string, action: ShiftButtonAction, style: number) =>
    ({ type: 2, style, label, custom_id: shiftButtonId(action, shiftId) });
  const answers = event === 'moved' || event === 'reminder'
    ? [button(text.canGo, 'yes', 3), button(text.cannotGo, 'no', 4)] : [];
  const buttons = event === 'vacancy' ? [button(text.takeIt, 'take', 1)] : answers;
  return buttons.length ? { components: [{ type: 1, components: buttons }] } : {};
}

/** Notices no edition restyles: the platform's own and the ones written by the host. */
function fixed(kind: NotificationTemplateKind, vars: Vars, text: Texts): Record<string, unknown> {
  const notice = (description: string, tone: EmbedTone = 'brand') => ({
    type: kind, embeds: [botEmbed({ tone, description })],
  });
  const guild = str(vars, 'guild_id', '?');
  const dated = (key: string) => {
    const value = moment(str(vars, key));
    if (!value) return text.soon;
    return value instanceof Date ? `<t:${Math.floor(value.getTime() / 1000)}:F>` : str(vars, key);
  };
  switch (kind) {
    case 'billing_renew_reminder':
      return notice(text.billingRenew(guild).replace('{{time}}', dated('expiresAt')), 'warning');
    case 'billing_grace':
      return notice(text.billingGrace(guild).replace('{{time}}', dated('graceUntil')), 'warning');
    case 'billing_expired':
      return notice(text.billingExpired(guild), 'danger');
    case 'screening_results':
      // The host's own message, posted as written.
      return {
        type: kind,
        content: str(vars, 'message', str(vars, 'preview', text.screeningReady(str(vars, 'editionName', text.edition)))),
      };
    default:
      return notice(str(vars, 'content', str(vars, 'summary', str(vars, 'matchup', text.other(kind)))));
  }
}

/** A channel or DM notice in the language of its tournament; `disabled` when the edition turned it off. */
export function buildNotificationTemplate(
  kind: NotificationTemplateKind,
  vars: Vars = {},
  language: TournamentLanguage = 'en',
  look: MessageLook = {},
): Record<string, unknown> {
  const text: Texts = TEXTS[language];
  const mapped = MAPPERS[kind]?.(vars, text, language);
  if (!mapped) return fixed(kind, vars, text);
  const template = resolveMessageTemplate(mapped.type, language, look.templates?.[mapped.type]);
  if (template.enabled === false) return { type: kind, disabled: true };
  const values: TemplateValues = {
    edition: str(vars, 'editionName', str(vars, 'edition', text.edition)),
    editionLogo: raw(look.logo ?? ''),
    editionBanner: raw(look.banner ?? ''),
    ...mapped.values,
  };
  const at = values.time instanceof Date ? values.time : undefined;
  return {
    type: kind,
    ...withoutEveryone(renderMessage(template, values, { color: look.color }, at), look.guildId),
    ...(kind === 'staff_shift' ? shiftButtons(vars, text) : {}),
  };
}

function withoutEveryone<T extends { allowed_mentions: { roles?: string[] } }>(message: T, guildId?: string | null): T {
  const { roles } = message.allowed_mentions;
  if (!roles || !guildId) return message;
  return {
    ...message,
    allowed_mentions: { ...message.allowed_mentions, roles: roles.filter((role) => role !== guildId) },
  };
}
