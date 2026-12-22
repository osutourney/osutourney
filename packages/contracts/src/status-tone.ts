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

export function statusToneFor(kind: StatusKind, status: string): StatusTone {
  const value = status.toLowerCase()

  if (kind === 'edition') {
    if (value === 'draft') return 'muted'
    if (value === 'registrations' || value === 'registration') return 'info'
    if (value === 'screening') return 'warning'
    if (value === 'assignment') return 'info'
    if (value === 'registrations_closed' || value === 'paused') return 'warning'
    if (value === 'ongoing' || value === 'ready' || value === 'published') return 'success'
    if (value === 'finished' || value === 'completed') return 'neutral'
    if (value === 'cancelled' || value === 'canceled') return 'danger'
  }

  if (kind === 'team' || kind === 'player' || kind === 'staff') {
    if (value === 'pending' || value === 'registered') return 'warning'
    if (value === 'accepted' || value === 'checked_in' || value === 'active') return 'success'
    if (value === 'rejected' || value === 'banned') return 'danger'
    if (value === 'screened') return 'danger'
  }

  if (kind === 'screening') {
    if (value === 'pending' || value === 'open') return 'warning'
    if (value === 'approved' || value === 'accepted') return 'success'
    if (value === 'rejected' || value === 'denied') return 'danger'
    if (value === 'finalized') return 'neutral'
  }

  if (kind === 'division') {
    if (value === 'pending') return 'warning'
    if (value === 'running' || value === 'active') return 'success'
    if (value === 'completed') return 'neutral'
  }

  if (kind === 'lobby') {
    if (value === 'open' || value === 'scheduled') return 'success'
    if (value === 'locked') return 'warning'
    if (value === 'closed') return 'muted'
  }

  if (kind === 'match') {
    if (value === 'scheduled' || value === 'postponed') return 'info'
    if (value === 'lobby_open') return 'warning'
    if (value === 'ongoing') return 'success'
    if (value === 'completed' || value === 'finished') return 'neutral'
    if (value === 'cancelled' || value === 'canceled') return 'danger'
  }

  if (kind === 'round') {
    if (value === 'pending' || value === 'ready') return 'muted'
    if (value === 'upcoming' || value === 'scheduled') return 'info'
    if (value === 'ongoing') return 'success'
    if (value === 'finished' || value === 'completed') return 'neutral'
  }

  return 'neutral'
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
