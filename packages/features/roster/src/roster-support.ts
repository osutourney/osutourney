import { DomainError, type DomainErrorKind } from '@osutourney/domain-kit';
import type { CreateTeamDto, UpdatePlayerDto, UpdateTeamDto } from '@osutourney/contracts';
import { eligibilityRank, readRosterRules, type RosterRules } from '@osutourney/rules/roster-rules';
import { type TournamentLanguage } from '@osutourney/rules/tournament-language';
import type { teamInvites } from '@osutourney/database/roster';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

export function asJson(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function playerPp(profile: unknown): number | null {
  const raw = asJson(profile);
  const value = raw.pp ?? raw.performance;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function editionMaxPerformance(edition: {
  settings?: unknown
  maxPerformance?: number | null
}): number | null {
  if (typeof edition.maxPerformance === 'number') return edition.maxPerformance
  const eligibility = asJson(readEditionSettings(edition.settings).eligibility);
  const value = eligibility.maxPerformance ?? eligibility.maxPp;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Normalize create/update team DTO (icon → logoUrl) for Go/Nest field parity. */
export function normalizeTeamInput(input: CreateTeamDto | UpdateTeamDto) {
  const { icon, ...rest } = input as CreateTeamDto & UpdateTeamDto;
  const logoUrl = rest.logoUrl ?? icon ?? undefined;
  const next = { ...rest } as Record<string, unknown>;
  if (logoUrl !== undefined) next.logoUrl = logoUrl;
  delete next.icon;
  return next;
}

/** Keys of `teams.settings` only the bot writes: what it names in Discord, it must have made. */
const BOT_TEAM_SETTINGS = ['discordRoleId'];

/** Settings sent by a person, with the bot's own keys taken from what is stored instead. */
export function withBotSettings(incoming: unknown, stored: unknown): Record<string, unknown> {
  const next = { ...asJson(incoming) } as Record<string, unknown>;
  const current = asJson(stored) as Record<string, unknown>;
  for (const key of BOT_TEAM_SETTINGS) {
    if (key in current) next[key] = current[key];
    else delete next[key];
  }
  return next;
}

/** Next `Auto A##` label; continues past existing auto names instead of restarting at A01. */
export function nextAutoTeamName(existingNames: Iterable<string>, createdInRun = 0): string {
  let max = 0;
  for (const name of existingNames) {
    const match = /^Auto A(\d+)$/i.exec(String(name).trim());
    if (!match) continue;
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `Auto A${String(max + createdInRun + 1).padStart(2, '0')}`;
}

/** Build player update patch from DTO (Nest/Go write-field set). */
export function buildPlayerUpdatePatch(
  input: UpdatePlayerDto,
  beforeProfile: Record<string, unknown> | object = {},
) {
  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) patch.status = input.status;
  if (input.rank !== undefined) patch.rank = input.rank;
  if (input.rating !== undefined) patch.rating = input.rating;
  if (input.badge !== undefined) patch.badge = input.badge;
  if (input.country !== undefined) patch.country = input.country;
  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.isReserve !== undefined) patch.isReserve = input.isReserve;
  if (input.team_id !== undefined) patch.team_id = input.team_id;
  if (input.profile || input.tier !== undefined) {
    patch.profile = {
      ...(beforeProfile as object),
      ...input.profile,
      ...(input.tier !== undefined ? { tierManual: input.tier != null } : {}),
    };
  }
  if (input.tier !== undefined) patch.tier = input.tier;
  return patch;
}

export const ROSTER_KIND_BY_CODE: Record<string, DomainErrorKind> = {
  NOT_FOUND: 'not_found',
  FORBIDDEN: 'forbidden',
  DISCORD_REQUIRED: 'forbidden',
  DUPLICATE: 'conflict',
  REGISTRATIONS_CLOSED: 'conflict',
  INVALID_STATE: 'conflict',
  TEAM_FULL: 'conflict',
  TIER_FULL: 'conflict',
  STATS_FROZEN: 'conflict',
  TIER_NEEDED: 'conflict',
  NOT_YOUR_TURN: 'forbidden',
  TURN_OVER: 'conflict',
  PLAYER_TAKEN: 'conflict',
  CAPTAIN_TAKEN: 'conflict',
  DRAFT_OPEN: 'conflict',
  UPSTREAM: 'upstream',
};

/** Roster rule failure; `code` is the stable machine reason, the kind drives the HTTP status. */
export class RosterError extends DomainError {
  constructor(message: string, code = 'ROSTER_ERROR') {
    super(message, ROSTER_KIND_BY_CODE[code] ?? 'invalid', code);
    this.name = 'RosterError';
  }
}

export type StaffActorOptions = {
  /**
   * The staff capability guard already let this person in. Without a staff row that allows it,
   * they administer the Discord server of the edition and act as a host.
   */
  guarded?: boolean;
};

/**
 * Edition eligibility used by auto-screen. osu! rank: lower = better, so `minRank` is the best
 * rank allowed and `maxRank` the worst. Empty rules = open.
 */
export function checkEditionEligibility(
  edition: {
    minRank?: number | null
    maxRank?: number | null
    countries?: unknown
    settings?: unknown
    maxPerformance?: number | null
  },
  player: {
    rank?: number | null; bws?: number | null; tier?: string | null;
    country?: string | null; pp?: number | null; profile?: unknown;
  },
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const rules = readRosterRules(edition.settings);
  const rank = eligibilityRank(rules, player);
  const minRank = typeof edition.minRank === 'number' ? edition.minRank : null;
  const maxRank = typeof edition.maxRank === 'number' ? edition.maxRank : null;
  if (rank == null && (minRank != null || maxRank != null)) reasons.push('rank_missing');
  if (rank != null && minRank != null && rank < minRank) reasons.push('rank_too_high');
  if (rank != null && maxRank != null && rank > maxRank) reasons.push('rank_too_low');
  const allowed = Array.isArray(edition.countries)
    ? edition.countries.map((c) => String(c).toUpperCase()).filter(Boolean)
    : [];
  if (allowed.length > 0) {
    const country = (player.country ?? '').toUpperCase();
    if (!country) reasons.push('country_missing');
    else if (!allowed.includes(country)) reasons.push('country_not_allowed');
  }
  const maxPp = editionMaxPerformance(edition);
  if (maxPp != null) {
    const pp = typeof player.pp === 'number' ? player.pp : playerPp(player.profile);
    if (pp == null) reasons.push('pp_missing');
    else if (pp > maxPp) reasons.push('pp_too_high');
  }
  if (rules?.tiers.length && !player.tier) reasons.push('tier_missing');
  return { ok: reasons.length === 0, reasons };
}

export const statsFrozen = (rules: RosterRules | null, now = Date.now()) =>
  rules?.statsFrozenAt != null && Date.parse(rules.statsFrozenAt) <= now;

/** Lets staff exceed the roster cap; the reason goes to the audit log. */
/** `force` exceeds the roster size (staff); `onlyIfFree` refuses to move a player out of a team. */
export type RosterOverride = { force?: boolean; reason?: string; onlyIfFree?: boolean };

export type TeamInviteNotice = {
  user_id: number;
  discord_id: string;
  teamName: string;
  edition: { id: number; name: string; tournament_id: number };
  /** Language of the tournament, for the link. */
  language: TournamentLanguage;
};

export type TeamInvite = typeof teamInvites.$inferSelect;

/** The player asked to join (the captain answers) instead of being invited (the player answers). */
export const isJoinRequest = (invite: Pick<TeamInvite, 'invited_by' | 'user_id'>) => invite.invited_by === invite.user_id;
