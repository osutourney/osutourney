/**
 * Rounds are never started by hand: their status follows dates and the edition.
 * - Edition not active: the round waits (`scheduled` when it has a start date, else `pending`).
 * - Edition active and no dates: the round is `ongoing`, so every round is playable
 *   from the start in whatever order staff need.
 * - Edition active and dates: `scheduled` before `startsAt`, `ongoing` between,
 *   `finished` from `endsAt`. Postponing or advancing a round is editing its dates.
 * A round already marked finished/completed stays finished.
 */
export type DerivedRoundStatus = 'pending' | 'scheduled' | 'ongoing' | 'finished';

export type RoundStatusInput = {
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  settings?: unknown;
};

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function time(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function deriveRoundStatus(
  round: RoundStatusInput,
  editionStatus: string,
  now: Date = new Date(),
): DerivedRoundStatus {
  const settings = asObject(round.settings);
  const stored = String(settings.status ?? '').toLowerCase();
  if (stored === 'finished' || stored === 'completed') return 'finished';
  if (settings.enabled === false) return 'pending';

  const startsAt = time(round.startsAt);
  const endsAt = time(round.endsAt);

  if (editionStatus === 'completed' || editionStatus === 'archived') return 'finished';
  if (editionStatus !== 'active') return startsAt !== null ? 'scheduled' : 'pending';

  const at = now.getTime();
  if (startsAt !== null && at < startsAt) return 'scheduled';
  if (endsAt !== null && at >= endsAt) return 'finished';
  return 'ongoing';
}
