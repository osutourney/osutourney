import { type NotificationTemplateKind } from '@osutourney/contracts/platform-features';
import { shiftButtonId, staffShiftNoticeVarsSchema, type ShiftButtonAction } from '@osutourney/contracts/staff-notices';
import { discordTimestamp, editionStatusLabel, type TournamentLanguage } from '@osutourney/rules/tournament-language';

type Vars = Record<string, unknown>;

function str(vars: Vars, key: string, fallback = ''): string {
  const value = vars[key];
  return typeof value === 'string' ? value : fallback;
}

/** An ISO date as a Discord timestamp, which every reader sees in their own language and zone. */
function moment(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : discordTimestamp(date);
}

const link = (url: string) => (url ? `: ${url}` : '.');

type Texts = {
  edition: string; team: string; someone: string; updated: string; soon: string; tbd: string; match: string;
  staffApply(edition: string, name: string): string;
  staffDecision(edition: string, accepted: boolean): string;
  teamInvite(team: string, edition: string, url: string): string;
  editionSurvey(edition: string, url: string): string;
  vodReminder(matchup: string, edition: string, url: string): string;
  follow(event: string, matchup: string, edition: string, at: string, url: string): string;
  teamMemberAdded(team: string, edition: string): string;
  teamMemberVerify(team: string, edition: string, url: string): string;
  registrationsClosed(edition: string, staff: boolean): string;
  lifecycle(edition: string, status: string): string;
  scoresLocked(edition: string, lobby: string): string;
  lobbyReminder(edition: string, matchup: string, minutes: string, when: string): string;
  startingSoon(edition: string): string;
  startsIn(matchup: string, minutes: string, when: string): string;
  lobby(index: string): string;
  lobbyReschedule(edition: string, matchup: string, when: string): string;
  roundsOmitted(edition: string, rounds: string): string;
  billingRenew(guild: string, when: string): string;
  billingGrace(guild: string, when: string): string;
  billingExpired(guild: string): string;
  screeningReady(edition: string): string;
  other(kind: string): string;
  shift(kind: string, role: string, match: string, edition: string, at: string, who: string): string;
  canGo: string; cannotGo: string; takeIt: string;
};

const TEXTS: Record<TournamentLanguage, Texts> = {
  en: {
    edition: 'Edition', team: 'team', someone: 'someone', updated: 'updated', soon: 'soon', tbd: 'TBD', match: 'match',
    staffApply: (edition, name) => `**${edition}** — new staff application: ${name}`,
    staffDecision: (edition, accepted) => `Your staff application for **${edition}** was ${accepted ? 'accepted' : 'rejected'}.`,
    follow: (event, matchup, edition, at, url) => `${({
      scheduled: `**${matchup}** is scheduled for ${at}`,
      rescheduled: `**${matchup}** moved to ${at}`,
      unscheduled: `**${matchup}** no longer has a date`,
      cancelled: matchup ? `**${matchup}** was cancelled` : `Something you follow was cancelled`,
      reminder: `**${matchup}** starts ${at}`,
      started: `**${matchup}** is starting now`,
      result: `**${matchup}** is over`,
    } as Record<string, string>)[event] ?? matchup}${edition ? ` · ${edition}` : ''}${link(url)}`,
    editionSurvey: (edition, url) => `**${edition}** is over. How was it? Leave a short review: stars, what went well and what to improve${link(url)}`,
    vodReminder: (matchup, edition, url) => `**${matchup}**${edition ? ` · ${edition}` : ''} has no video yet. If it was streamed, add the VOD link to the match${link(url)}`,
    teamInvite: (team, edition, url) => `You were invited to **${team}** in **${edition}**. Open the edition portal to accept or decline${link(url)}`,
    teamMemberAdded: (team, edition) => `You are now on team **${team}** in **${edition}**.`,
    teamMemberVerify: (team, edition, url) => `You were added to **${team}** in **${edition}**. Link your osu! account to finish verification${link(url)}`,
    registrationsClosed: (edition, staff) => `**${edition}** — ${staff ? 'staff' : 'player'} registrations are now closed.`,
    lifecycle: (edition, status) => `**${edition}** status is now **${status}**.`,
    scoresLocked: (edition, lobby) => `**${edition}** — scores locked for lobby #${lobby}.`,
    lobbyReminder: (edition, matchup, minutes, when) => `**${edition}** — ${matchup} starts in ~${minutes} min (${when}).`,
    startingSoon: (edition) => `${edition} — starting soon`,
    startsIn: (matchup, minutes, when) => `${matchup} starts in ~${minutes} min.\n**When:** ${when}`,
    lobby: (index) => `Lobby #${index}`,
    lobbyReschedule: (edition, matchup, when) => `**${edition}** — ${matchup} rescheduled to ${when}.`,
    roundsOmitted: (edition, rounds) => `**${edition}** — rounds omitted by structure update: ${rounds}`,
    billingRenew: (guild, when) => `Your OsuTourney Pro for guild \`${guild}\` ends ${when}. Renew to keep auto-referee and Pro features.`,
    billingGrace: (guild, when) => `Your OsuTourney Pro for guild \`${guild}\` is in a short grace period until ${when}. Renew now to avoid losing Pro.`,
    billingExpired: (guild) => `OsuTourney Pro for guild \`${guild}\` has expired. Purchase more prepaid months to restore Pro features.`,
    screeningReady: (edition) => `**${edition}** — screening results are ready.`,
    shift: (kind, role, match, edition, at, who) => {
      const place = ({ referee: 'referee', streamer: 'streamer', caster: 'commentator' } as Record<string, string>)[role] ?? role;
      return ({
        moved: `**${match}** · ${edition} moved to ${at}. You are down as ${place}: can you still make it?`,
        reminder: `**${match}** starts ${at} and you have not answered. Can you still make it?`,
        unanswered: `**${match}** · ${edition}: ${who} (${place}) has not answered about the new time, ${at}.`,
        vacancy: `**${edition}** needs a ${place} for **${match}**, ${at}.`,
        covered: `${who} took the ${place} place of **${match}** · ${edition}, ${at}.`,
        backup: `${who} is no longer ${place} of **${match}** · ${edition}, ${at}. You are still down for it: be ready to cover.`,
      } as Record<string, string>)[kind] ?? match;
    },
    canGo: 'I can', cannotGo: 'I can’t', takeIt: 'Take it',
    other: (kind) => `Notification: ${kind}`,
  },
  es: {
    edition: 'Edición', team: 'equipo', someone: 'alguien', updated: 'actualizada', soon: 'pronto', tbd: 'por definir', match: 'el match',
    staffApply: (edition, name) => `**${edition}** — nueva solicitud de staff: ${name}`,
    staffDecision: (edition, accepted) => `Tu solicitud de staff para **${edition}** fue ${accepted ? 'aceptada' : 'rechazada'}.`,
    follow: (event, matchup, edition, at, url) => `${({
      scheduled: `**${matchup}** quedó para ${at}`,
      rescheduled: `**${matchup}** cambió a ${at}`,
      unscheduled: `**${matchup}** se quedó sin fecha`,
      cancelled: matchup ? `Se canceló **${matchup}**` : `Se canceló algo que sigues`,
      reminder: `**${matchup}** empieza ${at}`,
      started: `**${matchup}** está empezando`,
      result: `**${matchup}** terminó`,
    } as Record<string, string>)[event] ?? matchup}${edition ? ` · ${edition}` : ''}${link(url)}`,
    editionSurvey: (edition, url) => `**${edition}** terminó. ¿Qué te pareció? Deja una reseña breve: estrellas, lo que salió bien y qué mejorar${link(url)}`,
    vodReminder: (matchup, edition, url) => `**${matchup}**${edition ? ` · ${edition}` : ''} todavía no tiene video. Si se transmitió, agrega el enlace del VOD al match${link(url)}`,
    teamInvite: (team, edition, url) => `Te invitaron a **${team}** en **${edition}**. Abre el portal de la edición para aceptar o rechazar${link(url)}`,
    teamMemberAdded: (team, edition) => `Ya eres parte del equipo **${team}** en **${edition}**.`,
    teamMemberVerify: (team, edition, url) => `Te añadieron a **${team}** en **${edition}**. Vincula tu cuenta de osu! para terminar la verificación${link(url)}`,
    registrationsClosed: (edition, staff) => `**${edition}** — las inscripciones de ${staff ? 'staff' : 'jugadores'} ya están cerradas.`,
    lifecycle: (edition, status) => `**${edition}** ahora está en estado **${status}**.`,
    scoresLocked: (edition, lobby) => `**${edition}** — puntuaciones cerradas en el lobby #${lobby}.`,
    lobbyReminder: (edition, matchup, minutes, when) => `**${edition}** — ${matchup} empieza en ~${minutes} min (${when}).`,
    startingSoon: (edition) => `${edition} — empieza pronto`,
    startsIn: (matchup, minutes, when) => `${matchup} empieza en ~${minutes} min.\n**Cuándo:** ${when}`,
    lobby: (index) => `Lobby #${index}`,
    lobbyReschedule: (edition, matchup, when) => `**${edition}** — ${matchup} se reprogramó: ${when}.`,
    roundsOmitted: (edition, rounds) => `**${edition}** — rondas omitidas al cambiar la estructura: ${rounds}`,
    billingRenew: (guild, when) => `Tu OsuTourney Pro del servidor \`${guild}\` termina ${when}. Renuévalo para conservar el árbitro automático y las funciones Pro.`,
    billingGrace: (guild, when) => `Tu OsuTourney Pro del servidor \`${guild}\` está en un breve periodo de gracia hasta ${when}. Renueva ahora para no perder Pro.`,
    billingExpired: (guild) => `El OsuTourney Pro del servidor \`${guild}\` venció. Compra más meses prepagados para recuperar las funciones Pro.`,
    screeningReady: (edition) => `**${edition}** — los resultados del screening están listos.`,
    shift: (kind, role, match, edition, at, who) => {
      const place = ({ referee: 'árbitro', streamer: 'streamer', caster: 'comentarista' } as Record<string, string>)[role] ?? role;
      return ({
        moved: `**${match}** · ${edition} cambió a ${at}. Estás como ${place}: ¿puedes?`,
        reminder: `**${match}** empieza ${at} y no has respondido. ¿Puedes cubrirlo como ${place}?`,
        unanswered: `**${match}** · ${edition}: ${who} (${place}) no ha respondido sobre el nuevo horario, ${at}.`,
        vacancy: `**${edition}** necesita ${place} para **${match}**, ${at}.`,
        covered: `${who} tomó el puesto de ${place} en **${match}** · ${edition}, ${at}.`,
        backup: `${who} ya no está como ${place} en **${match}** · ${edition}, ${at}. Tú sigues en el puesto: prepárate para cubrir.`,
      } as Record<string, string>)[kind] ?? match;
    },
    canGo: 'Sí puedo', cannotGo: 'No puedo', takeIt: 'Tomar',
    other: (kind) => `Notificación: ${kind}`,
  },
};

/** Text of a channel or DM notice in the language of its tournament. */
export function buildNotificationTemplate(
  kind: NotificationTemplateKind,
  vars: Vars = {},
  language: TournamentLanguage = 'en',
): Record<string, unknown> {
  const text = TEXTS[language];
  const edition = str(vars, 'editionName', str(vars, 'edition', text.edition));
  const team = str(vars, 'teamName', text.team);
  const guild = str(vars, 'guild_id', '?');
  /** Dates that are not ISO come already written by the caller, in UTC. */
  const when = (fallback: string) => {
    const raw = str(vars, 'when');
    if (!raw) return fallback;
    const shown = moment(raw);
    return shown === raw ? `${raw} UTC` : shown;
  };
  const notice = (content: string) => ({ type: kind, content });

  switch (kind) {
    case 'staff_apply':
      return notice(text.staffApply(edition, str(vars, 'name', str(vars, 'staffName', str(vars, 'playerName', text.someone)))));
    case 'staff_decision':
      return notice(text.staffDecision(edition, vars.accepted === true || vars.accepted === 'true'));
    case 'team_invite':
      return notice(text.teamInvite(team, edition, str(vars, 'inviteUrl')));
    case 'edition_survey':
      return notice(text.editionSurvey(edition, str(vars, 'surveyUrl')));
    case 'follow_update': {
      const event = str(vars, 'event');
      const at = Number(vars.at);
      // Discord shows the time in each reader's own zone.
      const moment = Number.isFinite(at) && at > 0 ? `<t:${at}:${event === 'reminder' ? 'R' : 'F'}>` : '';
      // Nothing is known about a deleted item, so the cancellation does not name it.
      const matchup = str(vars, 'matchup', event === 'cancelled' ? '' : text.match);
      return notice(text.follow(event, matchup, edition, moment, str(vars, 'url')));
    }
    case 'vod_reminder':
      return notice(text.vodReminder(str(vars, 'matchup', text.match), edition, str(vars, 'url')));
    case 'team_member_added':
      return notice(text.teamMemberAdded(team, edition));
    case 'team_member_verify':
      return notice(text.teamMemberVerify(team, edition, str(vars, 'verifyUrl')));
    case 'registrations_closed':
      return notice(text.registrationsClosed(edition, str(vars, 'kind') === 'staff'));
    case 'lifecycle': {
      const status = str(vars, 'status', text.updated);
      return notice(text.lifecycle(edition, str(vars, 'statusLabel', editionStatusLabel(status, language))));
    }
    case 'scores_locked':
      return notice(text.scoresLocked(edition, str(vars, 'lobbyIndex', '?')));
    case 'lobby_reminder': {
      const matchup = str(vars, 'matchup', text.match);
      const minutes = str(vars, 'minutes', '15');
      return {
        ...notice(text.lobbyReminder(edition, matchup, minutes, when(text.soon))),
        embeds: [{
          title: text.startingSoon(edition),
          description: text.startsIn(matchup, minutes, when(text.soon)),
          footer: { text: text.lobby(str(vars, 'lobbyIndex')) },
        }],
      };
    }
    case 'lobby_reschedule':
      return notice(text.lobbyReschedule(edition, str(vars, 'matchup', text.match), when(text.tbd)));
    case 'rounds_omitted':
      return notice(text.roundsOmitted(
        edition, Array.isArray(vars.roundLabels) ? vars.roundLabels.map(String).join(', ') : str(vars, 'rounds'),
      ));
    case 'billing_renew_reminder':
      return notice(text.billingRenew(guild, moment(str(vars, 'expiresAt', text.soon))));
    case 'billing_grace':
      return notice(text.billingGrace(guild, moment(str(vars, 'graceUntil', text.soon))));
    case 'billing_expired':
      return notice(text.billingExpired(guild));
    case 'screening_results':
      return notice(str(vars, 'message', str(vars, 'preview', text.screeningReady(edition))));
    case 'staff_shift': {
      const parsed = staffShiftNoticeVarsSchema.safeParse(vars);
      // A notice queued by another version still says something, without buttons.
      if (!parsed.success) return notice(str(vars, 'matchup', text.match));
      const shift = parsed.data;
      const shown = shift.at > 0 ? `<t:${shift.at}:${shift.event === 'reminder' ? 'R' : 'F'}>` : text.tbd;
      const button = (label: string, action: ShiftButtonAction, style: number) =>
        ({ type: 2, style, label, custom_id: shiftButtonId(action, shift.shiftId) });
      const asksAttendance = shift.event === 'moved' || shift.event === 'reminder';
      const answers = asksAttendance ? [button(text.canGo, 'yes', 3), button(text.cannotGo, 'no', 4)] : [];
      const buttons = shift.event === 'vacancy' ? [button(text.takeIt, 'take', 1)] : answers;
      return {
        ...notice(text.shift(shift.event, shift.role, shift.matchup, shift.editionName, shown, shift.who ?? text.someone)),
        ...(buttons.length ? { components: [{ type: 1, components: buttons }] } : {}),
      };
    }
    default:
      return notice(str(vars, 'content', str(vars, 'summary', text.other(kind))));
  }
}
