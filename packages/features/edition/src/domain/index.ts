import type {
  CreateEditionDto,
  CreatePhaseDto,
  UpdateEditionDto,
  UpdatePhaseDto,
} from '@osutourney/contracts/dashboard';
import { isEditionBrandFrozen } from '@osutourney/contracts/branding';
import { isRoundActive } from '@osutourney/contracts/competition';
import { sanitizeSiteTheme } from '@osutourney/contracts/site-theme';
import { rankStaffForCard, type StaffCardPerson } from '@osutourney/contracts/staff-card';
import { DomainError } from '@osutourney/domain-kit';

export type EditionStatus =
  | 'draft' | 'registration' | 'screening' | 'assignment' | 'active' | 'completed' | 'archived';

/** V1 flow. Screening and assignment are explicit, host-controlled gates. */
const transitions: Record<EditionStatus, EditionStatus[]> = {
  draft: ['registration', 'archived'],
  registration: ['draft', 'screening', 'archived'],
  screening: ['registration', 'assignment', 'archived'],
  assignment: ['screening', 'active', 'archived'],
  active: ['completed', 'archived'],
  completed: ['archived'],
  archived: [],
};

export function canTransitionEditionStatus(from: EditionStatus, to: EditionStatus): boolean {
  if (from === to) return true;
  return transitions[from]?.includes(to) ?? false;
}

export function validateEditionStatusTransition(from: EditionStatus, to: EditionStatus): void {
  if (!canTransitionEditionStatus(from, to)) {
    throw DomainError.conflict(`Invalid edition status transition: ${from} -> ${to}`);
  }
}

export type EditionStaffRow = { edition_id: number; roles: unknown; username: string; avatarUrl: string | null };

/**
 * Card staff per edition: every active staff member, most important first (host, co-host, …),
 * capped for the avatar stack, plus the real head count for "+N".
 */
export function staffByEdition(rows: EditionStaffRow[]): Map<number, { people: StaffCardPerson[]; total: number }> {
  const grouped = new Map<number, EditionStaffRow[]>();
  for (const row of rows) grouped.set(row.edition_id, [...(grouped.get(row.edition_id) ?? []), row]);
  const out = new Map<number, { people: StaffCardPerson[]; total: number }>();
  for (const [editionId, list] of grouped) out.set(editionId, rankStaffForCard(list));
  return out;
}

export interface EditionRepository {
  createWithDefaultPhase(input: CreateEditionDto & { index: number }): Promise<unknown>;
  get(id: number): Promise<any>;
  listByTournament(tournamentId: number): Promise<unknown[]>;
  /** Active staff of every edition of a tournament (users joined); callers pick the hosts. */
  listStaffByTournament(tournamentId: number): Promise<EditionStaffRow[]>;
  /** Tournament row used for brand resolution (logoUrl + settings). */
  getTournamentBrandSource(tournamentId: number): Promise<{ logoUrl?: unknown; settings?: unknown } | undefined>;
  listLifecycleCandidates(editionId?: number): Promise<Array<{ id: number; status: string; registrationClosesAt: Date | null; startsAt: Date | null; settings: Record<string, unknown> }>>;
  /** With `fromStatus`, only if the edition still has it; nothing is returned otherwise. */
  update(id: number, input: UpdateEditionDto, fromStatus?: string): Promise<unknown>;
  /** Writes only these top-level keys of `editions.settings`; the others stay as they are. */
  mergeSettings(id: number, values: Record<string, unknown>): Promise<unknown>;
  delete(id: number): Promise<unknown>;
  createPhase(input: CreatePhaseDto): Promise<unknown>;
  getPhase(id: number): Promise<unknown>;
  updatePhase(id: number, input: UpdatePhaseDto): Promise<unknown>;
  deletePhase(id: number): Promise<unknown>;
  listPhases(editionId: number): Promise<unknown[]>;
  createEligibilityPolicy(input: any): Promise<unknown>;
  getEligibilityPolicy(id: number): Promise<unknown>;
  listEligibilityPolicies(editionId: number): Promise<unknown[]>;
  updateEligibilityPolicy(id: number, input: any): Promise<unknown>;
  deleteEligibilityPolicy(id: number): Promise<unknown>;
  createCompositionTemplate(input: any): Promise<unknown>;
  getCompositionTemplate(id: number): Promise<unknown>;
  listCompositionTemplates(editionId: number): Promise<unknown[]>;
  listCompositionTemplatesGlobal(): Promise<unknown[]>;
  updateCompositionTemplate(id: number, input: any): Promise<unknown>;
  deleteCompositionTemplate(id: number): Promise<unknown>;
  getPlayerForEligibility(playerId: number): Promise<{
    id: number;
    edition_id: number;
    team_id: number | null;
    status: string;
    rank: number | null;
    profile: Record<string, unknown>;
  } | undefined>;
  updatePlayerEligibilityStatus(playerId: number, status: string, team_id?: number | null): Promise<unknown>;
  getTeamPlacement(editionId: number, teamId: number): Promise<{ id: number; division_id: number } | undefined>;
  listTournamentDivisionsForEdition(editionId: number): Promise<Array<{ id: number; settings: Record<string, unknown> | null }>>;
  updateTeamPlacementDivision(placementId: number, division_id: number, metadata?: Record<string, unknown>): Promise<unknown>;
  listRoundsByEdition(editionId: number): Promise<unknown[]>;
  recordDiscordSetupApply(editionId: number, input: Record<string, unknown>, output: Record<string, unknown>): Promise<unknown>;
  recordLifecycleRefresh(editionId: number | undefined, output: Record<string, unknown>): Promise<unknown>;
  /** Screening appeals still waiting for a staff decision. */
  countPendingScreeningAppeals(editionId: number): Promise<number>;
}

// Viewer brand resolution is intentionally centralized here. Edition colors override
// tournament settings.colors; callers do not perform ad-hoc fallbacks.
// Live editions keep `colors` empty (follow the tournament); `completed` writes a snapshot
// into `colors` (see updateEdition), after which tournament changes no longer apply.
export function resolveViewerColors(
  editionColors: Record<string, unknown>, tournamentSettings: Record<string, unknown>,
  edition?: { status?: unknown; settings?: unknown },
): Record<string, unknown> {
  if (Object.keys(editionColors).length > 0) return editionColors;
  const settings: JsonObject = isObject(edition?.settings) ? edition.settings as JsonObject : {};
  if (isEditionBrandFrozen(edition?.status, settings) && typeof settings.brandingSnapshotAt === 'string') {
    return editionColors;
  }
  const colors = tournamentSettings.colors;
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return {};
  return colors as Record<string, unknown>;
}

type JsonObject = Record<string, unknown>;


export function sanitizePortalTheme(theme: JsonObject): JsonObject {
  return sanitizeSiteTheme(theme) as JsonObject;
}

/**
 * Legacy `editions.portal` / `tournaments.settings.portal` JSON. The block builder is gone:
 * only the saved `theme` is still read (until it moves to `settings.theme`). Pages now live in
 * `site_pages` as BBCode.
 */
export type EditionPortal = { theme?: JsonObject } & JsonObject;

/** Keeps only the sanitized theme of a legacy portal document. */
export function normalizePortal(portal: unknown): EditionPortal {
  const source = isObject(portal) ? portal : {};
  const theme = isObject(source.theme) ? sanitizePortalTheme(source.theme) : undefined;
  return theme ? { theme } : {};
}

/** Tournament hub documents (`tournaments.settings.portal`) carry the same legacy shape. */
export const normalizeTournamentPortal = normalizePortal;

export function recomputeStructureFromRows(
  phases: Array<Record<string, unknown>>,
  rounds: Array<Record<string, unknown>>,
): JsonObject {
  return {
    sections: phases
      .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
      .map((phase) => ({
        id: phase.id,
        name: phase.name,
        type: phase.type,
        status: phase.status,
        rounds: rounds
          .filter((round) => round.phase_id === phase.id)
          .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
          .map((round) => ({
            id: round.id, name: round.name, index: round.index,
            startsAt: round.startsAt, endsAt: round.endsAt,
          })),
      })),
  };
}

/** Public vs manager visibility for draft editions. */
export function isEditionVisibleToViewer(status: string, includeDrafts: boolean): boolean {
  if (status !== 'draft') return true;
  return includeDrafts;
}

export function resolveIncludeDrafts(requested: boolean | undefined, canViewDrafts: boolean): boolean {
  return Boolean(requested && canViewDrafts);
}

export function filterEditionsByVisibility<T extends { status: string }>(
  editions: T[], includeDrafts: boolean,
): T[] {
  return editions.filter((edition) => isEditionVisibleToViewer(edition.status, includeDrafts));
}

export type LifecycleRound = {
  id: string;
  settings?: Record<string, unknown> | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
};

export type LifecycleEdition = {
  id: number;
  status: string;
  registrationClosesAt?: Date | string | null;
  startsAt?: Date | string | null;
  settings?: Record<string, unknown> | null;
};

export type LifecyclePlan = {
  /** Registration editions whose registration window has closed. */
  toScreening: number[];
};

export function isRoundEnabled(round: LifecycleRound): boolean {
  return isRoundActive(round.settings);
}

export function isRoundFinished(round: LifecycleRound, now = new Date()): boolean {
  const status = String(round.settings?.status ?? '');
  if (status === 'finished' || status === 'completed') return true;
  if (!round.endsAt) return false;
  return new Date(round.endsAt).getTime() <= now.getTime();
}

export function editionPaceOf(edition: LifecycleEdition): 'scheduled' | 'live' {
  const structure = isObject(edition.settings?.structure) ? edition.settings?.structure as JsonObject : {};
  return structure.pace === 'live' ? 'live' : 'scheduled';
}

/**
 * Pure planner for cron/on-demand edition lifecycle refresh.
 * V1 never jumps registration → active: screening and assignment are explicit
 * host-controlled gates. The only automatic step is closing registration.
 */
export function planEditionLifecycle(
  editions: LifecycleEdition[],
  _roundsByEdition: Record<number, LifecycleRound[]> = {},
  now = new Date(),
): LifecyclePlan {
  const toScreening: number[] = [];

  for (const edition of editions) {
    if (edition.status !== 'registration') continue;
    const closesAt = edition.registrationClosesAt ? new Date(edition.registrationClosesAt) : null;
    const startsAt = edition.startsAt ? new Date(edition.startsAt) : null;
    const dueByRegistration = closesAt !== null && closesAt.getTime() <= now.getTime();
    const dueByStart = startsAt !== null && startsAt.getTime() <= now.getTime();
    if (dueByRegistration || dueByStart) toScreening.push(edition.id);
  }

  return { toScreening };
}

export type EligibilitySubject = {
  status?: string | null;
  rank?: number | null;
  pp?: number | null;
  performance?: number | null;
};

export type EligibilityCheckResult = {
  ok: boolean;
  reasons: string[];
  onFail: string;
  demoteLevels?: number;
};

export function normalizeEligibilityOnFail(value: unknown): string {
  if (value === 'demote' || value === 'demote_division') return 'demote';
  if (value === 'reject' || value === 'remove_from_league') return 'reject';
  if (typeof value === 'string' && value.trim()) return value;
  return 'mark_ineligible';
}

export function evaluateEligibilityRules(
  rules: Record<string, unknown>,
  subject: EligibilitySubject,
): EligibilityCheckResult {
  const reasons: string[] = [];
  const onFail = normalizeEligibilityOnFail(rules.onFail);
  const demoteLevels = typeof rules.demoteLevels === 'number' ? rules.demoteLevels : undefined;

  if (typeof rules.minRank === 'number' && typeof subject.rank === 'number' && subject.rank > rules.minRank) {
    reasons.push('rank_too_low');
  }
  if (typeof rules.maxRank === 'number' && typeof subject.rank === 'number' && subject.rank < rules.maxRank) {
    reasons.push('rank_too_high');
  }
  const pp = subject.pp ?? subject.performance;
  if (typeof rules.maxPerformance === 'number' && typeof pp === 'number' && pp > rules.maxPerformance) {
    reasons.push('pp_too_high');
  }

  return { ok: reasons.length === 0, reasons, onFail, demoteLevels };
}

export type EligibilityApplyPlan =
  | { action: 'none' }
  | { action: 'mark_ineligible' }
  | { action: 'reject' }
  | { action: 'demote'; from_division_id: number; to_division_id: number; demoteLevels: number }
  | { action: 'withdraw'; from_division_id?: number; reason: 'demote_target_missing' };

export function divisionLevelOf(settings: Record<string, unknown> | null | undefined): number {
  const level = Number(settings?.level ?? 0);
  return Number.isFinite(level) && level > 0 ? level : 1;
}

export function planEligibilityApply(
  check: EligibilityCheckResult,
  context: {
    current_division_id?: number | null;
    divisionsByLevel: Map<number, number>;
  },
): EligibilityApplyPlan {
  if (check.ok) return { action: 'none' };
  if (check.onFail === 'reject') return { action: 'reject' };
  if (check.onFail === 'demote') {
    const currentId = context.current_division_id ?? undefined;
    if (!currentId) return { action: 'withdraw', reason: 'demote_target_missing' };
    let currentLevel: number | undefined;
    for (const [level, id] of context.divisionsByLevel) {
      if (id === currentId) currentLevel = level;
    }
    if (currentLevel === undefined) return { action: 'withdraw', from_division_id: currentId, reason: 'demote_target_missing' };
    const demoteLevels = check.demoteLevels ?? 1;
    const targetId = context.divisionsByLevel.get(currentLevel + demoteLevels);
    if (!targetId) return { action: 'withdraw', from_division_id: currentId, reason: 'demote_target_missing' };
    return {
      action: 'demote',
      from_division_id: currentId,
      to_division_id: targetId,
      demoteLevels,
    };
  }
  return { action: 'mark_ineligible' };
}

export function compositionTemplateVisible(
  template: { visibility?: string | null; isDefault?: boolean },
  scope: 'private' | 'edition' | 'public' = 'edition',
): boolean {
  const visibility = template.visibility ?? (template.isDefault ? 'edition' : 'private');
  if (scope === 'public') return visibility === 'public';
  if (scope === 'edition') return visibility === 'public' || visibility === 'edition';
  return true;
}

export type CompositionGalleryScope = 'public' | 'mine' | 'all';

export function compositionGalleryVisible(
  template: { visibility?: string | null; owner_user_id?: number | null; isDefault?: boolean },
  scope: CompositionGalleryScope,
  viewer_user_id?: number,
): boolean {
  const visibility = template.visibility ?? (template.isDefault ? 'edition' : 'private');
  const owner = template.owner_user_id ?? undefined;
  if (scope === 'public') return visibility === 'public';
  if (scope === 'mine') return Boolean(viewer_user_id && owner === viewer_user_id);
  return visibility === 'public' || Boolean(viewer_user_id && owner === viewer_user_id);
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export * from './site-pages.js';
export * from './portal-to-site-pages.js';
