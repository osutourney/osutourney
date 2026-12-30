import type { TournamentLanguage } from '@osutourney/contracts/tournament-language';

/**
 * Spanish for the broken rules a command can run into. The rules live in other packages and
 * speak English; one that is missing here is shown as it comes.
 */
export const DOMAIN_ERRORS_ES: Record<string, string> = {
  // Roster
  'Edition not found': 'No se encontró la edición.',
  'Team not found': 'No se encontró el equipo.',
  'Player not found': 'No se encontró al jugador.',
  'Staff member not found': 'Esa persona no está en el staff.',
  'Edition registrations are closed': 'Las inscripciones de esta edición están cerradas.',
  'Player is already registered': 'Ese jugador ya está inscrito.',
  'Use player registration for individual editions': 'Esta edición es individual: usa la inscripción de jugador.',
  'Teams are staff-managed in this edition': 'En esta edición los equipos los forma el staff.',
  'You already belong to a team': 'Ya estás en un equipo.',
  'That player already belongs to a team': 'Ese jugador ya está en un equipo.',
  'Only the captain can invite players': 'Solo el capitán puede invitar jugadores.',
  'You are already on the team': 'Ya estás en el equipo.',
  'Hosts and co-hosts are added on the website': 'Los hosts y co-hosts se añaden desde la web.',
  'Cannot edit your own staff membership': 'No puedes cambiar tu propio puesto de staff.',
  'Not staff in this edition': 'No eres parte del staff de esta edición.',
  'Missing manageAll': 'No tienes permiso para gestionar el staff.',
  'Only host can edit host or co-host': 'Solo el host puede cambiar a un host o co-host.',
  'Only host can grant host or co-host': 'Solo el host puede nombrar hosts o co-hosts.',
  'Cannot remove the last host': 'No se puede quitar al último host.',
  // Edition
  'The registration close date or the start date has passed: change it before opening registration':
    'La fecha de cierre o de inicio ya pasó. Cámbiala antes de abrir la inscripción.',
  // Bracket and matches
  'Bracket node not found': 'No se encontró el cruce del bracket.',
  'Bracket node does not contain both teams': 'Ese cruce todavía no tiene a los dos equipos.',
  'Target bracket node has no open team slot': 'El siguiente cruce ya tiene a sus dos equipos.',
  'Winner must be a team in the bracket node': 'El ganador debe ser uno de los equipos del cruce.',
  'Both teams are required to resolve a forfeit': 'Hacen falta los dos equipos para registrar el forfeit.',
  // Qualifier lobbies
  'Team not found in this edition': 'Ese equipo no está en esta edición.',
  'Team is not part of this edition': 'Ese equipo no está en esta edición.',
  'You are not on a team in this edition': 'No tienes equipo en esta edición.',
  'Only team members can manage qualifier lobby placement': 'Solo los miembros del equipo pueden elegir su lobby de qualifiers.',
  'Lobby not found': 'No se encontró el lobby.',
  'Linked lobby not found': 'No se encontró el lobby vinculado.',
  'Lobby is not tied to a qualifier round': 'Ese lobby no pertenece a una ronda de qualifiers.',
  'Only qualifier lobbies accept open joins': 'Solo puedes entrar por tu cuenta a lobbies de qualifiers.',
  'Bracket match lobbies cannot be joined this way': 'A los lobbies del bracket no se entra con este comando.',
  'Lobby is no longer open': 'Ese lobby ya no está abierto.',
  'Lobby is full': 'El lobby está lleno.',
  'Team is already in another qualifier lobby; use switch instead':
    'Tu equipo ya está en otro lobby de qualifiers: usa `/schedule switch-lobby`.',
  // Scheduling
  'round_id is required': 'Falta indicar `round_id`.',
  'Qualifier round not found in this edition': 'Esa ronda de qualifiers no está en esta edición.',
  'Match not found in this edition': 'Ese match no está en esta edición.',
  'Your team has no pending match': 'Tu equipo no tiene matches pendientes.',
  'Your team does not play that match': 'Tu equipo no juega ese match.',
  'That match is already decided': 'Ese match ya está decidido.',
  'That match has no lobby left to schedule': 'Ese match ya no tiene lobbies por programar.',
  'Schedule request not found': 'No se encontró la solicitud de horario.',
  'Schedule request has no team': 'La solicitud de horario no tiene equipo.',
  'Match-time proposals need captain agreement before staff approval':
    'El otro capitán debe aceptar el horario antes de que el staff lo confirme.',
  'Schedule request cannot be approved in its current status': 'Esa solicitud ya no se puede confirmar.',
};

const PATTERNS_ES: Array<[RegExp, (...parts: string[]) => string]> = [
  [/^Team needs at least (\d+) members \(including captain\)$/, (min) => `El equipo necesita al menos ${min} miembros, con el capitán.`],
  [/^Team can have at most (\d+) members \(including captain\)$/, (max) => `El equipo puede tener como máximo ${max} miembros, con el capitán.`],
  [/^Team is full \((\d+) players\)$/, (max) => `El equipo está completo (${max} jugadores).`],
  [/^The team already has (\d+)×(.+)$/, (total, tier) => `El equipo ya tiene ${total}×${tier}.`],
  [/^Member "(.+)" has no OsuTourney account yet — they must sign in first$/,
    (name) => `**${name}** todavía no tiene cuenta en OsuTourney: primero debe iniciar sesión.`],
  [/^Member "(.+)" has no Discord linked — they must link it in Settings first$/,
    (name) => `**${name}** no tiene Discord vinculado: primero debe vincularlo en Ajustes.`],
  [/^Unknown role: (.+)$/, (role) => `Ese rol de staff no existe: ${role}.`],
  [/^Cannot start the tournament: (\d+) screening appeals? (?:is|are) still pending$/,
    (total) => `No se puede iniciar el torneo: apelaciones de screening pendientes: ${total}.`],
];

export function domainErrorText(message: string, language: TournamentLanguage): string {
  if (language === 'en') return message;
  // `hasOwn`: a message is not trusted to be a key of the object.
  if (Object.hasOwn(DOMAIN_ERRORS_ES, message)) return DOMAIN_ERRORS_ES[message]!;
  for (const [pattern, text] of PATTERNS_ES) {
    const match = pattern.exec(message);
    if (match) return text(...match.slice(1));
  }
  return message;
}
