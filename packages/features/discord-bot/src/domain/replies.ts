import { editionStatusLabel, type TournamentLanguage } from '@osutourney/rules/tournament-language';

/** Lobby, match, mappool and player states. English shows them as they are stored. */
const STATUS_ES: Record<string, string> = {
  pending: 'pendiente', scheduled: 'programado', open: 'abierto', closed: 'cerrado', ongoing: 'en curso',
  running: 'en curso', live: 'en curso', active: 'activo', paused: 'en pausa', completed: 'terminado',
  finished: 'terminado', forfeit: 'forfeit', cancelled: 'cancelado', archived: 'archivado',
  draft: 'borrador', published: 'publicado', registered: 'inscrito', accepted: 'aceptado',
  rejected: 'rechazado', declined: 'rechazado', screened: 'fuera por screening', withdrawn: 'retirado',
};

const code = (names: string[]) => names.map((name) => `\`${name}\``);
const joined = (names: string[], and: string) => {
  const quoted = code(names);
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} ${and} ${quoted.at(-1)}`;
};

const en = {
  language: 'en' as TournamentLanguage,
  status: (status: string) => status,
  editionStatus: (status: string) => editionStatusLabel(status, 'en'),

  remind: {
    done: 'Done: you will get a message when this match moves, starts and ends.',
    linkFirst: 'Sign in on the site with this Discord account first, then press again.',
  },

  shift: {
    confirmed: 'Confirmed, thanks.',
    released: 'You are off this match. We will look for someone else.',
    taken: (user: string) => `${user} took it.`,
    gone: 'This is no longer open.',
    linkFirst: 'Link your Discord account on OsuTourney first.',
    noPermission: 'You do not have that staff role in this edition.',
  },
  unsupported: 'Unsupported interaction.',
  notImplemented: (path: string) => `Command \`${path}\` is not implemented.`,
  about: 'osuTourney Discord bot — slash commands for tournament ops.',
  required: (...names: string[]) => `${joined(names, 'and')} ${names.length > 1 ? 'are' : 'is'} required.`,
  invalidDate: (name: string) => `\`${name}\` must be a valid date, for example \`2026-11-14T20:00:00Z\`.`,

  noDiscordUser: 'Discord user was not provided.',
  noLinkedAccount: (url: string) => `No linked account. Link it here: ${url}`,
  link: (url: string) => `Link your account: ${url}`,
  linkFirst: (url: string) => `Link your account first: ${url}`,
  unlinked: 'Discord account unlinked.',
  followAdded: (name: string) => `You will get a DM about **${name}**.`,
  followStopped: 'You no longer follow it.',
  followNone: 'You follow nothing yet. Try /follow team.',

  serverOnly: 'This command must be used in a server.',
  noEdition: 'No active edition is configured for this server.',
  needsEditionAndAccount: 'An active edition and linked account are required.',
  noPermission: 'You do not have permission to use this command.',
  adminOnly: 'Only a server administrator can create the tournament.',

  notFound: {
    tournament: 'Tournament not found.', edition: 'Edition not found.', team: 'Team not found.', player: 'Player not found.',
    mappool: 'Mappool not found.', round: 'Round not found.', bracket: 'Bracket not found.', node: 'Bracket node not found.',
    lobby: 'Lobby not found.', match: 'Match not found.', scheduleRequest: 'Schedule request not found.',
  },
  empty: {
    tournaments: 'No tournaments found for this server.', editions: 'No editions found.', teams: 'No teams found.',
    staff: 'No staff members found.', mappools: 'No mappools found.', rounds: 'No rounds found.', brackets: 'No brackets found.',
    lobbies: 'No lobbies found.', matches: 'No matches found.', schedule: 'No scheduled matches found.',
    players: 'No registered players found.',
  },

  active: 'active',
  published: 'published',
  freeAgent: 'Free agent',
  seed: 'seed',
  index: 'index',
  edition: 'edition',
  home: 'home',
  away: 'away',
  winner: 'winner',
  node: 'Node',
  match: 'Match',

  tournamentExists: (name: string) => `This server already has **${name}**.`,
  tournamentCreated: (name: string, id: number) => `Created tournament **${name}** (\`${id}\`).`,
  createTournamentFirst: 'Create a tournament first.',
  updated: (name: string) => `Updated **${name}**.`,
  editionCreated: (name: string, id: number) => `Created edition **${name}** (\`${id}\`).`,
  cannotOpen: (status: string) => `The edition cannot be opened while its status is **${status}**.`,
  cannotClose: (status: string) => `The edition cannot be closed while its status is **${status}**.`,
  invalidTransition: (from: string, to: string) => `Invalid status transition: ${from} → ${to}.`,
  editionStatusSet: (name: string, status: string) => `**${name}** status set to **${status}**.`,

  alreadyRegistered: (edition: string) => `You are already registered for **${edition}**.`,
  registered: (player: string, edition: string) => `Registered **${player}** for **${edition}**.`,
  teamCreated: (name: string, id: number, invites: boolean) =>
    `Created team **${name}** (\`${id}\`).${invites ? ' The members received their invites.' : ''}`,
  inviteSent: (player: string) => `Invite sent to **${player}**.`,
  joinRequestSent: 'Request sent. The team captain has to accept it.',
  joinedTeam: 'The captain had invited you: you are now on the team.',
  staffAdded: (id: number, role: string) => `Added staff \`${id}\` as **${role}**.`,
  staffRemoved: (id: number) => `Deactivated staff \`${id}\`.`,

  mappoolPublished: (name: string) => `Published **${name}**.`,
  packUnavailable: 'Pack generation queue is unavailable.',
  packQueued: (id: number) => `Pack generation queued for mappool \`${id}\`.`,
  jobFailed: 'Could not create job run.',
  nodeAdvanced: (id: number, winner: number) => `Advanced node \`${id}\` with winner \`${winner}\`.`,

  lobbyCreated: (name: string, id: number) => `Created lobby **${name}** (\`${id}\`).`,
  lobbyScheduled: (name: string, when: string) => `Scheduled **${name}** for ${when}.`,
  scoresLocked: (id: number, locked: boolean) => `Lobby \`${id}\` scores ${locked ? 'locked' : 'unlocked'}.`,
  lobbyLinked: (id: number, mp: string) => `Lobby \`${id}\` linked to osu! mp **${mp}**.`,
  lobbyRefereeUpdated: (id: number) => `Lobby \`${id}\` referee updated.`,
  importUnavailable: 'Score import queue is unavailable.',
  importQueued: (id: number) => `Score import queued for lobby \`${id}\`.`,
  invalidJson: '`payload` must be valid JSON.',
  importNeedsSource: '`payload` or `osu_match_id` is required.',

  matchWithoutLobby: 'That match has no lobby yet.',
  teamNotInMatch: 'That team does not play the match.',
  forfeitRecorded: (id: number) => `Forfeit recorded for match \`${id}\`.`,

  qualifierJoined: (name: string, id: number) => `Joined qualifier lobby **${name}** (\`${id}\`).`,
  qualifierSwitched: (name: string, id: number) => `Now in qualifier lobby **${name}** (\`${id}\`).`,
  lobbyProposed: (id: number) => `Lobby proposal created: \`${id}\`.`,
  scheduleRequested: (id: number) =>
    `Schedule request created: \`${id}\`. The other captain has to accept it on the website.`,
  scheduleConfirmed: (id: number) => `Schedule request \`${id}\` confirmed.`,
};

export type BotTexts = typeof en;

const es: BotTexts = {
  language: 'es',
  status: (status) => STATUS_ES[status] ?? status,
  editionStatus: (status) => editionStatusLabel(status, 'es'),

  remind: {
    done: 'Listo: te avisaremos cuando el partido cambie, empiece y termine.',
    linkFirst: 'Primero entra al sitio con esta cuenta de Discord y vuelve a pulsar.',
  },

  shift: {
    confirmed: 'Confirmado, gracias.',
    released: 'Ya no estás en este partido. Buscaremos a alguien más.',
    taken: (user: string) => `Lo tomó ${user}.`,
    gone: 'Esto ya no está disponible.',
    linkFirst: 'Primero vincula tu cuenta de Discord en OsuTourney.',
    noPermission: 'No tienes ese cargo de staff en esta edición.',
  },
  unsupported: 'Interacción no compatible.',
  notImplemented: (path) => `El comando \`${path}\` no está disponible.`,
  about: 'Bot de Discord de osuTourney — comandos para organizar y jugar torneos.',
  required: (...names) => `Falta indicar ${joined(names, 'y')}.`,
  invalidDate: (name) => `\`${name}\` debe ser una fecha válida, por ejemplo \`2026-11-14T20:00:00Z\`.`,

  noDiscordUser: 'Discord no indicó qué usuario eres.',
  noLinkedAccount: (url) => `No tienes una cuenta vinculada. Vincúlala aquí: ${url}`,
  link: (url) => `Vincula tu cuenta: ${url}`,
  linkFirst: (url) => `Primero vincula tu cuenta: ${url}`,
  unlinked: 'Cuenta de Discord desvinculada.',
  followAdded: (name) => `Te avisaremos por DM sobre **${name}**.`,
  followStopped: 'Ya no lo sigues.',
  followNone: 'Todavía no sigues nada. Prueba /follow team.',

  serverOnly: 'Este comando solo funciona dentro de un servidor.',
  noEdition: 'Este servidor no tiene ninguna edición activa.',
  needsEditionAndAccount: 'Hacen falta una edición activa y una cuenta vinculada.',
  noPermission: 'No tienes permiso para usar este comando.',
  adminOnly: 'Solo un administrador del servidor puede crear el torneo.',

  notFound: {
    tournament: 'No se encontró el torneo.', edition: 'No se encontró la edición.', team: 'No se encontró el equipo.',
    player: 'No se encontró al jugador.', mappool: 'No se encontró el mappool.', round: 'No se encontró la ronda.',
    bracket: 'No se encontró el bracket.', node: 'No se encontró el cruce del bracket.', lobby: 'No se encontró el lobby.',
    match: 'No se encontró el match.', scheduleRequest: 'No se encontró la solicitud de horario.',
  },
  empty: {
    tournaments: 'Este servidor no tiene torneos.', editions: 'No hay ediciones.', teams: 'No hay equipos.',
    staff: 'No hay miembros de staff.', mappools: 'No hay mappools.', rounds: 'No hay rondas.', brackets: 'No hay brackets.',
    lobbies: 'No hay lobbies.', matches: 'No hay matches.', schedule: 'No hay matches programados.',
    players: 'No hay jugadores inscritos.',
  },

  active: 'activo',
  published: 'publicado',
  freeAgent: 'Agente libre',
  seed: 'seed',
  index: 'orden',
  edition: 'edición',
  home: 'local',
  away: 'visitante',
  winner: 'ganador',
  node: 'Cruce',
  match: 'Match',

  tournamentExists: (name) => `Este servidor ya tiene **${name}**.`,
  tournamentCreated: (name, id) => `Torneo **${name}** creado (\`${id}\`).`,
  createTournamentFirst: 'Primero crea un torneo.',
  updated: (name) => `**${name}** se actualizó.`,
  editionCreated: (name, id) => `Edición **${name}** creada (\`${id}\`).`,
  cannotOpen: (status) => `No se puede abrir la edición en estado **${status}**.`,
  cannotClose: (status) => `No se puede cerrar la edición en estado **${status}**.`,
  invalidTransition: (from, to) => `No se puede pasar de **${from}** a **${to}**.`,
  editionStatusSet: (name, status) => `**${name}** ahora está en estado **${status}**.`,

  alreadyRegistered: (edition) => `Ya tienes tu inscripción en **${edition}**.`,
  registered: (player, edition) => `**${player}** ya tiene su inscripción en **${edition}**.`,
  teamCreated: (name, id, invites) =>
    `Equipo **${name}** creado (\`${id}\`).${invites ? ' Los miembros recibieron su invitación.' : ''}`,
  inviteSent: (player) => `Invitación enviada a **${player}**.`,
  joinRequestSent: 'Solicitud enviada. El capitán del equipo tiene que aceptarla.',
  joinedTeam: 'El capitán ya te había invitado: ahora estás en el equipo.',
  staffAdded: (id, role) => `Usuario \`${id}\` añadido al staff como **${role}**.`,
  staffRemoved: (id) => `Usuario \`${id}\` retirado del staff.`,

  mappoolPublished: (name) => `**${name}** publicado.`,
  packUnavailable: 'La generación de packs no está disponible.',
  packQueued: (id) => `El pack del mappool \`${id}\` está en cola.`,
  jobFailed: 'No se pudo crear la tarea.',
  nodeAdvanced: (id, winner) => `El equipo \`${winner}\` avanza como ganador del cruce \`${id}\`.`,

  lobbyCreated: (name, id) => `Lobby **${name}** creado (\`${id}\`).`,
  lobbyScheduled: (name, when) => `**${name}** programado para ${when}.`,
  scoresLocked: (id, locked) => `Puntuaciones del lobby \`${id}\` ${locked ? 'cerradas' : 'abiertas'}.`,
  lobbyLinked: (id, mp) => `Lobby \`${id}\` vinculado al mp de osu! **${mp}**.`,
  lobbyRefereeUpdated: (id) => `Árbitro del lobby \`${id}\` actualizado.`,
  importUnavailable: 'La importación de puntuaciones no está disponible.',
  importQueued: (id) => `La importación de puntuaciones del lobby \`${id}\` está en cola.`,
  invalidJson: '`payload` debe ser un JSON válido.',
  importNeedsSource: 'Falta indicar `payload` u `osu_match_id`.',

  matchWithoutLobby: 'Ese match todavía no tiene lobby.',
  teamNotInMatch: 'Ese equipo no juega el match.',
  forfeitRecorded: (id) => `Forfeit registrado en el match \`${id}\`.`,

  qualifierJoined: (name, id) => `Tu equipo entró al lobby de qualifiers **${name}** (\`${id}\`).`,
  qualifierSwitched: (name, id) => `Tu equipo ahora está en el lobby de qualifiers **${name}** (\`${id}\`).`,
  lobbyProposed: (id) => `Propuesta de lobby creada: \`${id}\`.`,
  scheduleRequested: (id) => `Solicitud de horario creada: \`${id}\`. El otro capitán debe aceptarla en la web.`,
  scheduleConfirmed: (id) => `Solicitud de horario \`${id}\` confirmada.`,
};

export const BOT_TEXTS: Record<TournamentLanguage, BotTexts> = { en, es };

/** What a command answers, written once the language is known. */
export type Reply = (text: BotTexts) => string;
