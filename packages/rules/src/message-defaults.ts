/** The built-in messages of the bot, in both languages. */
import { MESSAGE_TYPES, type MessageTemplate, type MessageType } from '@osutourney/contracts/message-templates';
import type { TournamentLanguage } from './tournament-language.js';

/** Values every message of an edition can use. */
const COMMON = ['edition', 'editionLogo', 'editionBanner'] as const;
const MATCH = ['matchup', 'time', 'timeRelative', 'url'] as const;
const SHIFT = ['matchup', 'role', 'who', 'time', 'timeRelative'] as const;

const NOTICE = [
  'matchup', 'home', 'away', 'stage', 'matchLabel', 'time', 'timeRelative', 'url', 'mpLink', 'streamUrl', 'referee',
  'players',
] as const;

const OWN_PLACEHOLDERS: Record<MessageType, readonly string[]> = {
  match_ping: NOTICE,
  stream_started: NOTICE,
  match_live: [...NOTICE, 'score', 'draftLines'],
  bracket_advance: ['team', 'stage', 'nextStage', 'matchup', 'score', 'url'],
  bracket_champion: ['team', 'stage', 'matchup', 'score', 'url'],
  mappool_released: ['pool', 'maps', 'showcaseUrl'],
  weekly_digest: ['list', 'count', 'url'],
  match_results: [
    'title', 'stage', 'matchLabel', 'matchNumber', 'home', 'away', 'score', 'homeScore', 'awayScore', 'bestOf',
    'winner', 'winnerEmoji', 'redEmoji', 'blueEmoji', 'matchUrl', 'mpLink', 'streams', 'vods', 'table',
    'closestSlot', 'closestDifference', 'referee', 'refereeAvatar', 'otherReferees', 'streamers', 'casters',
    'winnerLogo', 'time', 'timeRelative', 'topScore',
  ],
  follow_scheduled: MATCH, follow_rescheduled: MATCH, follow_unscheduled: MATCH, follow_cancelled: MATCH,
  follow_reminder: MATCH, follow_started: MATCH, follow_result: MATCH,
  lobby_reminder: ['matchup', 'minutes', 'time', 'timeRelative', 'lobby'],
  lobby_reschedule: ['matchup', 'time', 'timeRelative'],
  scores_locked: ['lobby'],
  vod_reminder: ['matchup', 'url'],
  registrations_closed: ['audience'],
  lifecycle: ['status'],
  rounds_omitted: ['rounds'],
  edition_survey: ['url'],
  team_invite: ['team', 'url'],
  team_member_added: ['team'],
  team_member_verify: ['team', 'url'],
  staff_apply: ['name'],
  staff_decision: ['decision'],
  staff_shift_moved: SHIFT, staff_shift_reminder: SHIFT, staff_shift_unanswered: SHIFT,
  staff_shift_vacancy: SHIFT, staff_shift_covered: SHIFT, staff_shift_backup: SHIFT,
};

export const MESSAGE_PLACEHOLDERS = Object.fromEntries(
  MESSAGE_TYPES.map((type) => [type, [...OWN_PLACEHOLDERS[type], ...COMMON]]),
) as unknown as Record<MessageType, readonly string[]>;

const base = (title: string, description: string, extra: MessageTemplate = {}): MessageTemplate => ({
  color: 'edition', title, description, thumbnail: '{{editionLogo}}', footer: '{{edition}}', ...extra,
});

const RESULTS: Record<TournamentLanguage, MessageTemplate> = {
  en: results({
    matchLabel: '{{matchLabel}}', bestOf: 'Best of {{bestOf}}', takes: 'takes the match', mp: 'osu! match',
    closest: 'Closest game: `{{closestSlot}}`, decided by {{closestDifference}} points',
    top: 'Top score',
    referee: 'Referee', referees: 'Referees', streamer: 'Streamer', caster: 'Caster',
  }),
  es: results({
    matchLabel: '{{matchLabel}}', bestOf: 'Al mejor de {{bestOf}}', takes: 'gana el partido', mp: 'Partida de osu!',
    closest: 'Mapa más reñido: `{{closestSlot}}`, por {{closestDifference}} puntos',
    top: 'Mejor puntuación',
    referee: 'Árbitro', referees: 'Árbitros', streamer: 'Streamer', caster: 'Comentarista',
  }),
};

function results(word: Record<string, string>): MessageTemplate {
  return {
    color: 'edition',
    author: `${word.referee}: {{referee}}`,
    authorIcon: '{{refereeAvatar}}',
    title: `{{title}} {{stage}} - ${word.matchLabel}`,
    url: '{{matchUrl}}',
    description: [
      '{{redEmoji}} **{{home}}** {{score}} **{{away}}** {{blueEmoji}}',
      `${word.bestOf} · {{winnerEmoji}} **{{winner}}** ${word.takes}`,
      `[${word.mp}]({{mpLink}})`,
      '{{streams}}',
      '{{vods}}',
      '{{table}}',
      word.closest,
      `${word.top}: {{topScore}}`,
      `${word.referees}: {{otherReferees}}`,
      `${word.streamer}: {{streamers}}`,
      `${word.caster}: {{casters}}`,
    ].join('\n'),
    thumbnail: '{{editionLogo}}',
    footer: '{{title}} - {{stage}}',
    redEmoji: '🟥',
    blueEmoji: '🟦',
  };
}

const when = (name: string) => [{ name, value: '{{time}}\n{{timeRelative}}' }];

const EN: Record<MessageType, MessageTemplate> = {
  match_results: RESULTS.en,
  match_live: base('🔴 {{matchup}}', '{{score}}\n{{draftLines}}\n[Watch the stream]({{streamUrl}})', {
    url: '{{url}}', footer: '{{edition}} · {{stage}}',
  }),
  bracket_advance: base('⏫ {{team}} advances', '**{{team}}** moves on to {{nextStage}}.\n{{matchup}} {{score}}', {
    enabled: false, url: '{{url}}',
  }),
  bracket_champion: base('🏆 {{team}}', '**{{team}}** wins {{edition}}!\n{{matchup}} {{score}}', {
    url: '{{url}}', image: '{{editionBanner}}',
  }),
  mappool_released: base('🗺️ {{pool}}', '{{maps}}\n[Showcase]({{showcaseUrl}})', { url: '{{showcaseUrl}}' }),
  weekly_digest: base('🗓️ This week', '{{list}}\n[Full schedule]({{url}})', {
    enabled: false, url: '{{url}}', schedule: { weekday: 1, hour: 12 },
  }),
  match_ping: base('⏰ {{matchup}}', 'Your match starts {{timeRelative}}. Be in the lobby on time.\n[osu! match]({{mpLink}}) · [Match page]({{url}})', {
    content: '{{players}}', url: '{{url}}', fields: [...when('When'), { name: 'Referee', value: '{{referee}}' }],
  }),
  stream_started: base('🔴 {{matchup}}', '**{{matchup}}** is live.\n[Watch the stream]({{streamUrl}})', {
    url: '{{streamUrl}}', image: '{{editionBanner}}', footer: '{{edition}} · {{stage}}',
  }),
  follow_scheduled: base('📅 {{matchup}}', 'The match has a date.', { url: '{{url}}', fields: when('When') }),
  follow_rescheduled: base('🔁 {{matchup}}', 'The match moved.', { url: '{{url}}', fields: when('New time') }),
  follow_unscheduled: base('⏸️ {{matchup}}', '**{{matchup}}** no longer has a date.', { url: '{{url}}' }),
  follow_cancelled: base('✖️ Cancelled', 'Cancelled: **{{matchup}}**', { url: '{{url}}' }),
  follow_reminder: base('⏰ {{matchup}}', '**{{matchup}}** starts {{timeRelative}}.', {
    url: '{{url}}', fields: when('When'), image: '{{editionBanner}}',
  }),
  follow_started: base('🔴 {{matchup}}', '**{{matchup}}** is starting now.', { url: '{{url}}', image: '{{editionBanner}}' }),
  follow_result: base('🏁 {{matchup}}', '**{{matchup}}** is over.', { url: '{{url}}' }),
  lobby_reminder: base('⏰ Starting soon', '{{matchup}} starts in ~{{minutes}} min.', {
    fields: when('When'), footer: '{{edition}} · Lobby #{{lobby}}',
  }),
  lobby_reschedule: base('🔁 {{matchup}}', '**{{matchup}}** was rescheduled.', { fields: when('New time') }),
  scores_locked: base('🔒 Scores locked', 'Scores are locked for lobby #{{lobby}}.'),
  vod_reminder: base('🎬 {{matchup}}', '**{{matchup}}** has no video yet. If it was streamed, add the VOD link to the match.\n[Open the matches]({{url}})', { url: '{{url}}' }),
  registrations_closed: base('🚪 Registrations closed', '{{audience}} registrations for **{{edition}}** are now closed.'),
  lifecycle: base('📣 {{edition}}', '**{{edition}}** is now **{{status}}**.', { image: '{{editionBanner}}' }),
  rounds_omitted: base('🗂️ Rounds omitted', 'Rounds omitted by a structure update: {{rounds}}'),
  edition_survey: base('⭐ How was {{edition}}?', '**{{edition}}** is over. Leave a short review: stars, what went well and what to improve.\n[Leave a review]({{url}})', { url: '{{url}}' }),
  team_invite: base('✉️ {{team}}', 'You were invited to **{{team}}** in **{{edition}}**. Open the edition portal to accept or decline.\n[Open the portal]({{url}})', { url: '{{url}}' }),
  team_member_added: base('🤝 {{team}}', 'You are now on team **{{team}}** in **{{edition}}**.'),
  team_member_verify: base('🔗 {{team}}', 'You were added to **{{team}}** in **{{edition}}**. Link your osu! account to finish verification.\n[Link your account]({{url}})', { url: '{{url}}' }),
  staff_apply: base('🙋 New staff application', '**{{edition}}**: {{name}} applied to staff.'),
  staff_decision: base('📋 Staff application', 'Your staff application for **{{edition}}** was {{decision}}.'),
  staff_shift_moved: base('🔁 {{matchup}}', 'The match moved to {{time}}. You are down as {{role}}: can you still make it?'),
  staff_shift_reminder: base('⏰ {{matchup}}', '**{{matchup}}** starts {{time}} and you have not answered. Can you still make it?'),
  staff_shift_unanswered: base('❔ {{matchup}}', '{{who}} ({{role}}) has not answered about the new time, {{time}}.'),
  staff_shift_vacancy: base('🆘 {{matchup}}', '**{{edition}}** needs a {{role}} for **{{matchup}}**, {{time}}.'),
  staff_shift_covered: base('✅ {{matchup}}', '{{who}} took the {{role}} place of **{{matchup}}**, {{time}}.'),
  staff_shift_backup: base('🔄 {{matchup}}', '{{who}} is no longer {{role}} of **{{matchup}}**, {{time}}. You are still down for it: be ready to cover.'),
};

const ES: Record<MessageType, MessageTemplate> = {
  match_results: RESULTS.es,
  match_live: base('🔴 {{matchup}}', '{{score}}\n{{draftLines}}\n[Ver la transmisión]({{streamUrl}})', {
    url: '{{url}}', footer: '{{edition}} · {{stage}}',
  }),
  bracket_advance: base('⏫ {{team}} avanza', '**{{team}}** pasa a {{nextStage}}.\n{{matchup}} {{score}}', {
    enabled: false, url: '{{url}}',
  }),
  bracket_champion: base('🏆 {{team}}', '¡**{{team}}** gana {{edition}}!\n{{matchup}} {{score}}', {
    url: '{{url}}', image: '{{editionBanner}}',
  }),
  mappool_released: base('🗺️ {{pool}}', '{{maps}}\n[Showcase]({{showcaseUrl}})', { url: '{{showcaseUrl}}' }),
  weekly_digest: base('🗓️ Esta semana', '{{list}}\n[Calendario completo]({{url}})', {
    enabled: false, url: '{{url}}', schedule: { weekday: 1, hour: 12 },
  }),
  match_ping: base('⏰ {{matchup}}', 'Su partido empieza {{timeRelative}}. Entren al lobby a tiempo.\n[Partida de osu!]({{mpLink}}) · [Ver el partido]({{url}})', {
    content: '{{players}}', url: '{{url}}', fields: [...when('Cuándo'), { name: 'Árbitro', value: '{{referee}}' }],
  }),
  stream_started: base('🔴 {{matchup}}', '**{{matchup}}** está en vivo.\n[Ver la transmisión]({{streamUrl}})', {
    url: '{{streamUrl}}', image: '{{editionBanner}}', footer: '{{edition}} · {{stage}}',
  }),
  follow_scheduled: base('📅 {{matchup}}', 'El partido ya tiene fecha.', { url: '{{url}}', fields: when('Cuándo') }),
  follow_rescheduled: base('🔁 {{matchup}}', 'El partido cambió de horario.', { url: '{{url}}', fields: when('Nuevo horario') }),
  follow_unscheduled: base('⏸️ {{matchup}}', '**{{matchup}}** se quedó sin fecha.', { url: '{{url}}' }),
  follow_cancelled: base('✖️ Cancelado', 'Se canceló: **{{matchup}}**', { url: '{{url}}' }),
  follow_reminder: base('⏰ {{matchup}}', '**{{matchup}}** empieza {{timeRelative}}.', {
    url: '{{url}}', fields: when('Cuándo'), image: '{{editionBanner}}',
  }),
  follow_started: base('🔴 {{matchup}}', '**{{matchup}}** está empezando.', { url: '{{url}}', image: '{{editionBanner}}' }),
  follow_result: base('🏁 {{matchup}}', '**{{matchup}}** terminó.', { url: '{{url}}' }),
  lobby_reminder: base('⏰ Empieza pronto', '{{matchup}} empieza en ~{{minutes}} min.', {
    fields: when('Cuándo'), footer: '{{edition}} · Lobby #{{lobby}}',
  }),
  lobby_reschedule: base('🔁 {{matchup}}', '**{{matchup}}** se reprogramó.', { fields: when('Nuevo horario') }),
  scores_locked: base('🔒 Puntuaciones cerradas', 'Las puntuaciones del lobby #{{lobby}} están cerradas.'),
  vod_reminder: base('🎬 {{matchup}}', '**{{matchup}}** todavía no tiene video. Si se transmitió, agrega el enlace del VOD al partido.\n[Abrir los partidos]({{url}})', { url: '{{url}}' }),
  registrations_closed: base('🚪 Inscripciones cerradas', 'Las inscripciones de {{audience}} de **{{edition}}** ya están cerradas.'),
  lifecycle: base('📣 {{edition}}', '**{{edition}}** ahora está en estado **{{status}}**.', { image: '{{editionBanner}}' }),
  rounds_omitted: base('🗂️ Rondas omitidas', 'Rondas omitidas al cambiar la estructura: {{rounds}}'),
  edition_survey: base('⭐ ¿Qué tal {{edition}}?', '**{{edition}}** terminó. Deja una reseña breve: estrellas, lo que salió bien y qué mejorar.\n[Dejar una reseña]({{url}})', { url: '{{url}}' }),
  team_invite: base('✉️ {{team}}', 'Te invitaron a **{{team}}** en **{{edition}}**. Abre el portal de la edición para aceptar o rechazar.\n[Abrir el portal]({{url}})', { url: '{{url}}' }),
  team_member_added: base('🤝 {{team}}', 'Ya eres parte del equipo **{{team}}** en **{{edition}}**.'),
  team_member_verify: base('🔗 {{team}}', 'Te añadieron a **{{team}}** en **{{edition}}**. Vincula tu cuenta de osu! para terminar la verificación.\n[Vincular tu cuenta]({{url}})', { url: '{{url}}' }),
  staff_apply: base('🙋 Nueva solicitud de staff', '**{{edition}}**: {{name}} pidió entrar al staff.'),
  staff_decision: base('📋 Solicitud de staff', 'Tu solicitud de staff para **{{edition}}** fue {{decision}}.'),
  staff_shift_moved: base('🔁 {{matchup}}', 'El partido cambió a {{time}}. Estás como {{role}}: ¿puedes?'),
  staff_shift_reminder: base('⏰ {{matchup}}', '**{{matchup}}** empieza {{time}} y no has respondido. ¿Puedes cubrirlo como {{role}}?'),
  staff_shift_unanswered: base('❔ {{matchup}}', '{{who}} ({{role}}) no ha respondido sobre el nuevo horario, {{time}}.'),
  staff_shift_vacancy: base('🆘 {{matchup}}', '**{{edition}}** necesita {{role}} para **{{matchup}}**, {{time}}.'),
  staff_shift_covered: base('✅ {{matchup}}', '{{who}} tomó el puesto de {{role}} en **{{matchup}}**, {{time}}.'),
  staff_shift_backup: base('🔄 {{matchup}}', '{{who}} ya no está como {{role}} en **{{matchup}}**, {{time}}. Tú sigues en el puesto: prepárate para cubrir.'),
};

export const DEFAULT_MESSAGES: Record<TournamentLanguage, Record<MessageType, MessageTemplate>> = { en: EN, es: ES };

const SAMPLE_TIME = new Date('2027-03-06T18:00:00Z');

/** Made-up values, to see a template while it is edited and to send a test. */
export function sampleValues(language: TournamentLanguage): Record<string, string | Date | { raw: string }> {
  const es = language === 'es';
  return {
    edition: 'Cup #2', matchup: 'Red team vs Blue team', team: 'Red team', name: 'peppy', who: 'peppy',
    role: es ? 'árbitro' : 'referee', minutes: '15', lobby: '3', rounds: 'QF, SF',
    status: es ? 'en curso' : 'active', audience: es ? 'jugadores' : 'Player', decision: es ? 'aceptada' : 'accepted',
    url: 'https://osutourney.com', time: SAMPLE_TIME, timeRelative: SAMPLE_TIME,
    score: { raw: '`3 : 2`' }, nextStage: 'SF', pool: 'QF', count: '2',
    draftLines: { raw: '🟥 pick `NM1`\n🟦 ban `HD2`' },
    maps: { raw: '**NM1** Artist - Title [Insane]\n**HD1** Artist - Title [Extra]' },
    showcaseUrl: { raw: 'https://osutourney.com' },
    list: { raw: '<t:1804356000:f> · Red team vs Blue team' },
    topScore: { raw: '**peppy** · 1,000,000 (`HD1`)' },
    home: 'Red team', away: 'Blue team', stage: es ? 'Cuartos de final' : 'Quarterfinals',
    matchLabel: es ? 'Partido 6' : 'Match 6', mpLink: 'https://osu.ppy.sh/community/matches/1',
    streamUrl: 'https://twitch.tv/osutourney', referee: 'peppy', players: { raw: '@player1 @player2' },
  };
}
