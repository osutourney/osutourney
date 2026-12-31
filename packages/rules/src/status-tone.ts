/**
 * Tone of an entity status (edition, team, player, match…): the site's status chips and the
 * `statusTone` of the bbx context (as a bbxlang `[badge type=…]`) share it.
 */
export type StatusKind =
  | 'edition'
  | 'team'
  | 'player'
  | 'staff'
  | 'lobby'
  | 'match'
  | 'round'
  | 'screening'
  | 'division'
  | 'generic'

export type StatusTone = 'muted' | 'info' | 'success' | 'warning' | 'danger' | 'neutral'

/** Traffic light of a status wherever it means the same for every kind. */
const BASE_TONES: Record<string, StatusTone> = {
  // Done well or working now.
  accepted: 'success', active: 'success', applied: 'success', approved: 'success', checked_in: 'success',
  confirmed: 'success', ok: 'success', ongoing: 'success', open: 'success', paid: 'success',
  published: 'success', ready: 'success', released: 'success', sent: 'success', verified: 'success',
  // Waiting on someone.
  forming: 'warning', locked: 'warning', needs_permissions: 'warning', past_due: 'warning',
  paused: 'warning', pending: 'warning', registered: 'warning', registrations_closed: 'warning',
  screening: 'warning', unverified: 'warning',
  // Under way, nothing to do.
  assignment: 'info', peer_accepted: 'info', postponed: 'info', processing: 'info', queued: 'info',
  registration: 'info', saved: 'info', scheduled: 'info', upcoming: 'info',
  // Failed or refused.
  banned: 'danger', cancelled: 'danger', declined: 'danger', denied: 'danger', expired: 'danger',
  failed: 'danger', forfeit: 'danger', rejected: 'danger', revoked: 'danger', screened: 'danger',
  // Over or switched off.
  archived: 'muted', closed: 'muted', disabled: 'muted', draft: 'muted', inactive: 'muted',
  completed: 'neutral', finalized: 'neutral', refunded: 'neutral',
};

/** Where a kind reads a status its own way. */
const KIND_TONES: Partial<Record<StatusKind, Record<string, StatusTone>>> = {
  lobby: { scheduled: 'success' },
  match: { lobby_open: 'warning' },
  round: { pending: 'muted', ready: 'muted' },
  generic: { completed: 'success' },
};

export function statusToneFor(kind: StatusKind, status: string): StatusTone {
  const value = status.toLowerCase();
  const canonical = STATUS_ALIASES[value] ?? value;
  return KIND_TONES[kind]?.[canonical] ?? BASE_TONES[canonical] ?? 'neutral';
}

/** bbxlang `[badge]` type of a tone. */
export type BbxBadgeType = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export function statusBadgeType(kind: StatusKind, status: string | null | undefined): BbxBadgeType {
  if (!status) return 'neutral';
  const tone = statusToneFor(kind, status);
  if (tone === 'danger') return 'error';
  if (tone === 'muted') return 'neutral';
  return tone;
}

/** Statuses that mean the same; labels exist only for the canonical one. */
const STATUS_ALIASES: Record<string, string> = {
  in_progress: 'ongoing', live: 'ongoing', playing: 'ongoing', running: 'ongoing',
  finished: 'completed', done: 'completed', canceled: 'cancelled', registrations: 'registration',
};

/** Statuses with a text in the site catalog (`edition.statuses.<kind>.<status>`). */
export const STATUS_LABELS = {
  edition: ['draft', 'registration', 'screening', 'assignment', 'active', 'completed', 'archived'],
  match: ['pending', 'scheduled', 'postponed', 'lobby_open', 'ongoing', 'completed', 'forfeit', 'cancelled'],
  lobby: ['scheduled', 'open', 'ongoing', 'locked', 'closed', 'completed', 'cancelled'],
  round: ['pending', 'scheduled', 'ongoing', 'completed'],
  team: ['forming', 'pending', 'confirmed', 'active', 'rejected'],
  player: ['registered', 'pending', 'confirmed', 'active', 'screened', 'rejected', 'banned'],
  screening: ['pending', 'open', 'approved', 'accepted', 'rejected', 'denied', 'finalized'],
  division: ['pending', 'ongoing', 'active', 'completed'],
  generic: [
    'active', 'inactive', 'disabled', 'draft', 'published', 'pending', 'approved', 'accepted', 'peer_accepted',
    'rejected', 'declined', 'denied', 'cancelled', 'expired', 'completed', 'confirmed', 'checked_in', 'failed',
    'queued', 'scheduled', 'ongoing', 'open', 'closed', 'saved', 'applied', 'needs_permissions', 'paid',
    'refunded', 'verified', 'unverified', 'past_due',
  ],
} as const satisfies Partial<Record<StatusKind, readonly string[]>>;

/** Site catalog key with the text of a status, or null when it has none. */
export function statusLabelKey(kind: StatusKind, status: string | null | undefined): string | null {
  if (!status) return null;
  const value = status.toLowerCase();
  const canonical = STATUS_ALIASES[value] ?? value;
  const known: Partial<Record<StatusKind, readonly string[]>> = STATUS_LABELS;
  return known[kind]?.includes(canonical) ? `edition.statuses.${kind}.${canonical}` : null;
}
