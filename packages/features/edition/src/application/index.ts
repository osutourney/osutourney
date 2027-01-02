import type { AuditWriter } from '@osutourney/audit';
import { PendingAppealsError } from '@osutourney/domain-kit';
import type {
  CreateCompositionTemplateDto,
  CreateEditionDto,
  CreateEligibilityPolicyDto,
  CreatePhaseDto,
  UpdateCompositionTemplateDto,
  UpdateEditionDto,
  UpdateEligibilityPolicyDto,
  UpdatePhaseDto,
} from '@osutourney/contracts/dashboard';
import {
  buildEditionBrandingSnapshot,
  resolveEditionBrandColor,
  resolveEditionBrandMedia,
  withBrandingSnapshot,
} from '@osutourney/contracts/branding';
import { editionMatchRulesSchema } from '@osutourney/contracts/competition';
import {
  keepServerOwnedSettings,
  copiedDiscordSetup,
  copiedEditionSettings,
  SERVER_OWNED_EDITION_SETTINGS,
  withoutEditionSecrets,
} from '@osutourney/rules/edition-settings';
import {
  compositionGalleryVisible, compositionTemplateVisible, divisionLevelOf,
  evaluateEligibilityRules, filterEditionsByVisibility, staffByEdition, isEditionVisibleToViewer, normalizePortal,
  planEditionLifecycle, planEligibilityApply, recomputeStructureFromRows,
  resolveIncludeDrafts, resolveViewerColors, sanitizePortalTheme, validateEditionStatusTransition,
  type CompositionGalleryScope, type EditionPortal, type EditionRepository, type EditionStatus,
  type EligibilitySubject,
} from '../domain/index.js';
import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { DomainError } from '@osutourney/domain-kit';

export * from './edition-irc.js';
export * from './discord-setup.js';
export * from './message-templates.js';
import { asObject, auditResult, isObject, mergeEditionSettings } from './shared.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

export async function createEdition(repo: EditionRepository, audit: AuditWriter, input: CreateEditionDto, actor_id?: string) {
  const siblings = await repo.listByTournament(input.tournament_id) as Array<{ index?: number }>;
  const nextIndex =
    input.index ??
    siblings.reduce((max, row) => Math.max(max, Number(row.index ?? -1)), -1) + 1;
  const { copy_from_edition_id, ...fields } = input;
  const source = copy_from_edition_id == null ? undefined : await repo.get(Number(copy_from_edition_id));
  if (copy_from_edition_id != null && Number(source?.edition.tournament_id) !== Number(input.tournament_id)) {
    throw DomainError.notFound('The edition to copy is not of this tournament');
  }
  const copied = source?.edition;
  const discordSetup = copied ? copiedDiscordSetup(copied.settings) : undefined;
  const result = await repo.createWithDefaultPhase({
    ...fields,
    ...(copied ? { teamRosterMin: fields.teamRosterMin ?? copied.teamRosterMin, colors: copied.colors } : {}),
    // Every later step goes through the transition rules.
    status: 'draft',
    settings: {
      ...keepServerOwnedSettings(
        { ...(copied ? copiedEditionSettings(copied.settings) : {}), ...asObject(input.settings) }, undefined,
      ),
      // Server-owned, so it only ever comes from the copied edition, never from the form.
      ...(discordSetup ? { discordSetup } : {}),
    },
    index: nextIndex,
    portal: normalizePortal(copied ? copied.portal : input.portal ?? {}) as Record<string, unknown>,
  });
  await audit({ actor_id, action: 'edition.create', entityType: 'edition', after: result, metadata: { edition_id: (result as any).edition.id } });
  return result;
}
/**
 * Brand snapshot hook: the only moment an edition stops following tournament branding is the
 * transition TO `completed`. Every status write (PATCH edition, PATCH status, lifecycle refresh)
 * goes through `updateEdition`, so the snapshot is applied here.
 */
async function withCompletedBrandingSnapshot(
  repo: EditionRepository, id: number, input: UpdateEditionDto,
): Promise<UpdateEditionDto> {
  if (input.status !== 'completed') return input;
  const row = await repo.get(id);
  if (!row || row.edition.status === 'completed') return input;
  const snapshot = buildEditionBrandingSnapshot(row.tournament);
  const settings = asObject(input.settings ?? row.edition.settings);
  return {
    ...input,
    colors: snapshot.colors,
    settings: withBrandingSnapshot(settings, snapshot),
  };
}

/**
 * Every status write passes here: only valid steps, no start (`active`) while appeals wait for a
 * decision, and no open registration with a past close or start date (the worker would close it again).
 */
async function assertStatusChange(repo: EditionRepository, id: number, input: UpdateEditionDto): Promise<string | undefined> {
  if (input.status === undefined) return;
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  if (row.edition.status === input.status) return;
  const from = row.edition.status as string;
  validateEditionStatusTransition(row.edition.status as EditionStatus, input.status as EditionStatus);
  if (input.status === 'registration') {
    const { toScreening } = planEditionLifecycle([{
      id,
      status: 'registration',
      registrationClosesAt: input.registrationClosesAt === undefined ? row.edition.registrationClosesAt : input.registrationClosesAt,
      startsAt: input.startsAt === undefined ? row.edition.startsAt : input.startsAt,
    }]);
    if (toScreening.length > 0) {
      throw DomainError.conflict(
        'The registration close date or the start date has passed: change it before opening registration',
        'REGISTRATION_DATES_PAST',
      );
    }
  }
  if (input.status !== 'active') return from;
  const pending = await repo.countPendingScreeningAppeals(id);
  if (pending > 0) throw new PendingAppealsError(pending);
  return from;
}

/** What players signed up for: fixed from the first registration on. */
const LOCKED_WITH_ENTRANTS = ['gamemode', 'teamSize', 'teamFormationMode'] as const;

async function assertUnlockedRules(repo: EditionRepository, id: number, input: UpdateEditionDto) {
  if (LOCKED_WITH_ENTRANTS.every((key) => input[key] === undefined)) return;
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  // Old rows hold other spellings of the formation mode (`captain`): compare what they mean.
  const meaning = (key: (typeof LOCKED_WITH_ENTRANTS)[number], value: unknown) =>
    key === 'teamFormationMode' ? normalizeTeamFormationMode(value) : value;
  const same = (key: (typeof LOCKED_WITH_ENTRANTS)[number]) =>
    input[key] === undefined || meaning(key, input[key]) === meaning(key, row.edition[key]);
  if (LOCKED_WITH_ENTRANTS.every(same)) return;
  if (await repo.countEntrants(id) === 0) return;
  throw DomainError.conflict(
    'Game mode, team size and team formation cannot change once players have registered',
    'RULES_LOCKED',
  );
}

/** Takes the license an edition needs to leave draft; throws when there is none to take. */
export type OpenEdition = (edition: { id: number; tournamentId: number }) => Promise<unknown>;

export async function updateEdition(
  repo: EditionRepository, audit: AuditWriter, id: number, input: UpdateEditionDto, actor_id?: string, open?: OpenEdition,
) {
  await assertUnlockedRules(repo, id, input);
  const fromStatus = await assertStatusChange(repo, id, input);
  if (open && fromStatus === 'draft' && input.status !== 'archived') {
    const row = await repo.get(id);
    if (!row) throw DomainError.notFound('Edition not found');
    await open({ id, tournamentId: Number(row.edition.tournament_id) });
  }
  let next = input.portal !== undefined
    ? { ...input, portal: normalizePortal(input.portal) as Record<string, unknown> }
    : input;
  if (input.settings !== undefined) {
    // Forms send the settings they loaded, without the credentials: keep what only the server writes.
    const row = await repo.get(id);
    if (!row) throw DomainError.notFound('Edition not found');
    next = { ...next, settings: keepServerOwnedSettings(asObject(input.settings), row.edition.settings) };
  }
  const payload = await withCompletedBrandingSnapshot(repo, id, next);
  // Completing takes the brand snapshot, so then the branding keys are the ones being written.
  const keepStored = payload.settings === undefined ? undefined : SERVER_OWNED_EDITION_SETTINGS
    .filter((key) => payload.status !== 'completed' || !key.startsWith('branding'));
  const saved = await repo.update(id, payload, fromStatus, keepStored);
  if (fromStatus !== undefined && !saved) {
    throw DomainError.conflict('The edition changed meanwhile: reload and try again');
  }
  const updated = withoutEditionSecrets(saved);
  return auditResult(audit, 'edition.update', 'edition', updated, actor_id, { edition_id: id });
}

export async function deleteEdition(repo: EditionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  const deleted = withoutEditionSecrets(await repo.delete(id));
  return auditResult(audit, 'edition.delete', 'edition', deleted, actor_id, { edition_id: id });
}
export async function updateEditionStatus(
  repo: EditionRepository, audit: AuditWriter, id: number, status: EditionStatus, actor_id?: string, open?: OpenEdition,
) {
  return updateEdition(repo, audit, id, { status }, actor_id, open);
}
/** Legacy portal document of an edition: only the saved theme is left in it. */
export async function getEditionPortal(repo: EditionRepository, id: number): Promise<EditionPortal> {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return normalizePortal(row.edition.portal);
}

export async function patchEditionTheme(
  repo: EditionRepository, audit: AuditWriter, id: number, theme: Record<string, unknown>, actor_id?: string,
) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const portal = normalizePortal({
    ...asObject(row.edition.portal),
    theme: sanitizePortalTheme(theme),
  });
  return updateEdition(repo, audit, id, { portal: portal as Record<string, unknown> }, actor_id);
}
/**
 * Adds `brand` (icon/cover/banner/favicon: tournament assets for live editions, snapshot when
 * completed), `staff` (active staff, most important first) and `staff_count` for the edition cards.
 */
async function withEditionBrand<T extends { id?: unknown; status?: unknown; settings?: unknown }>(
  repo: EditionRepository, tournamentId: number, rows: T[],
) {
  const tournament = await repo.getTournamentBrandSource(tournamentId) ?? {};
  const staff = staffByEdition(await repo.listStaffByTournament(tournamentId));
  return rows.map((row) => ({
    ...withoutEditionSecrets(row),
    // Old rows still hold the retired page builder there (over 30 KB each): only the theme is read.
    ...('portal' in row ? { portal: normalizePortal(row.portal) } : {}),
    staff: staff.get(Number(row.id))?.people ?? [],
    staff_count: staff.get(Number(row.id))?.total ?? 0,
    brand: {
      ...resolveEditionBrandMedia({ status: row.status, editionSettings: row.settings, tournament }),
      color: resolveEditionBrandColor({ status: row.status, editionSettings: row.settings, tournament }),
    },
  }));
}

export async function listEditionsByTournament(repo: EditionRepository, tournamentId: number) {
  return withEditionBrand(repo, tournamentId, await repo.listByTournament(tournamentId) as Array<{ id?: unknown; status?: unknown; settings?: unknown }>);
}

export async function listVisibleEditionsByTournament(
  repo: EditionRepository,
  tournamentId: number,
  options: { includeDrafts?: boolean; canViewDrafts?: boolean } = {},
) {
  const includeDrafts = resolveIncludeDrafts(options.includeDrafts, Boolean(options.canViewDrafts));
  const rows = await repo.listByTournament(tournamentId) as Array<{ id?: unknown; status: string; settings?: unknown }>;
  return withEditionBrand(repo, tournamentId, filterEditionsByVisibility(rows, includeDrafts));
}

export async function getEditionViewer(
  repo: EditionRepository,
  id: number,
  options: { includeDrafts?: boolean; canViewDrafts?: boolean } = {},
) {
  const result = await repo.get(id);
  if (!result) throw DomainError.notFound('Edition not found');
  const includeDrafts = resolveIncludeDrafts(options.includeDrafts, Boolean(options.canViewDrafts));
  if (!isEditionVisibleToViewer(result.edition.status as string, includeDrafts)) {
    throw DomainError.notFound('Edition not found');
  }
  const portal = normalizePortal(result.edition.portal);
  return {
    ...withoutEditionSecrets(result.edition),
    colors: resolveViewerColors(result.edition.colors as Record<string, unknown>, result.tournament.settings, result.edition),
    brand: {
      ...resolveEditionBrandMedia({
        status: result.edition.status,
        editionSettings: result.edition.settings,
        tournament: result.tournament,
      }),
      color: resolveEditionBrandColor({
        status: result.edition.status,
        editionSettings: result.edition.settings,
        tournament: result.tournament,
      }),
    },
    portal,
    tournament: result.tournament,
    phases: await repo.listPhases(id),
  };
}

export async function createPhase(repo: EditionRepository, audit: AuditWriter, input: CreatePhaseDto, actor_id?: string) {
  return auditResult(audit, 'phase.create', 'phase', await repo.createPhase(input), actor_id, { edition_id: input.edition_id });
}
export const getPhase = (repo: EditionRepository, id: number) => repo.getPhase(id);
export async function updatePhase(repo: EditionRepository, audit: AuditWriter, id: number, input: UpdatePhaseDto, actor_id?: string) {
  return auditResult(audit, 'phase.update', 'phase', await repo.updatePhase(id, input), actor_id);
}
export async function deletePhase(repo: EditionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  return auditResult(audit, 'phase.delete', 'phase', await repo.deletePhase(id), actor_id);
}
export const listPhases = (repo: EditionRepository, editionId: number) => repo.listPhases(editionId);

export async function createEligibilityPolicy(
  repo: EditionRepository, audit: AuditWriter, input: CreateEligibilityPolicyDto, actor_id?: string,
) {
  return auditResult(audit, 'eligibility-policy.create', 'eligibility_policy', await repo.createEligibilityPolicy(input), actor_id, { edition_id: input.edition_id });
}
export const getEligibilityPolicy = (repo: EditionRepository, id: number) => repo.getEligibilityPolicy(id);
export const listEligibilityPolicies = (repo: EditionRepository, editionId: number) => repo.listEligibilityPolicies(editionId);
export async function updateEligibilityPolicy(
  repo: EditionRepository, audit: AuditWriter, id: number, input: UpdateEligibilityPolicyDto, actor_id?: string,
) {
  return auditResult(audit, 'eligibility-policy.update', 'eligibility_policy', await repo.updateEligibilityPolicy(id, input), actor_id);
}
export async function deleteEligibilityPolicy(repo: EditionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  return auditResult(audit, 'eligibility-policy.delete', 'eligibility_policy', await repo.deleteEligibilityPolicy(id), actor_id);
}
export async function evaluateEligibilityPolicy(
  repo: EditionRepository, policyId: number, subject: EligibilitySubject,
) {
  const policy = await repo.getEligibilityPolicy(policyId) as { rules?: Record<string, unknown>; enabled?: boolean } | undefined;
  if (!policy) throw DomainError.notFound('Eligibility policy not found');
  if (policy.enabled === false) return { ok: true, reasons: [], onFail: 'mark_ineligible' };
  return evaluateEligibilityRules(asObject(policy.rules), subject);
}

export async function evaluateEligibilityForPlayer(
  repo: EditionRepository, policyId: number, playerId: number,
) {
  const player = await repo.getPlayerForEligibility(playerId);
  if (!player) throw DomainError.notFound('Player not found');
  const profile = asObject(player.profile);
  return evaluateEligibilityPolicy(repo, policyId, {
    status: player.status,
    rank: player.rank,
    pp: typeof profile.pp === 'number' ? profile.pp : undefined,
    performance: typeof profile.performance === 'number' ? profile.performance : undefined,
  });
}

export async function applyEligibilityToPlayer(
  repo: EditionRepository, audit: AuditWriter, policyId: number, playerId: number, actor_id?: string,
) {
  const policy = await repo.getEligibilityPolicy(policyId) as {
    edition_id?: number; rules?: Record<string, unknown>; enabled?: boolean;
  } | undefined;
  if (!policy) throw DomainError.notFound('Eligibility policy not found');
  const player = await repo.getPlayerForEligibility(playerId);
  if (!player) throw DomainError.notFound('Player not found');
  if (policy.edition_id && policy.edition_id !== player.edition_id) {
    throw DomainError.invalid('Player does not belong to policy edition');
  }

  const check = policy.enabled === false
    ? { ok: true, reasons: [] as string[], onFail: 'mark_ineligible' }
    : evaluateEligibilityRules(asObject(policy.rules), {
      status: player.status,
      rank: player.rank,
      pp: typeof asObject(player.profile).pp === 'number' ? asObject(player.profile).pp as number : undefined,
      performance: typeof asObject(player.profile).performance === 'number'
        ? asObject(player.profile).performance as number
        : undefined,
    });

  const placement = player.team_id
    ? await repo.getTeamPlacement(player.edition_id, player.team_id)
    : undefined;
  const divisions = await repo.listTournamentDivisionsForEdition(player.edition_id);
  const divisionsByLevel = new Map<number, number>();
  for (const division of divisions) {
    divisionsByLevel.set(divisionLevelOf(division.settings), division.id);
  }
  const plan = planEligibilityApply(check, {
    current_division_id: placement?.division_id,
    divisionsByLevel,
  });

  let playerAfter: unknown = player;
  let placementAfter: unknown = placement;
  if (plan.action === 'mark_ineligible') {
    playerAfter = await repo.updatePlayerEligibilityStatus(playerId, 'ineligible');
  } else if (plan.action === 'reject' || plan.action === 'withdraw') {
    playerAfter = await repo.updatePlayerEligibilityStatus(playerId, 'rejected', null);
  } else if (plan.action === 'demote' && placement) {
    placementAfter = await repo.updateTeamPlacementDivision(placement.id, plan.to_division_id, {
      eligibility: {
        action: 'demoted',
        reasons: check.reasons,
        demoteLevels: plan.demoteLevels,
        from_division_id: plan.from_division_id,
      },
    });
  }

  const result = { check, plan, player: playerAfter, placement: placementAfter };
  await audit({
    actor_id,
    action: 'eligibility-policy.apply-to-player',
    entityType: 'eligibility_policy',
    entityId: String(policyId),
    after: result,
    metadata: { player_id: playerId, edition_id: player.edition_id },
  });
  return result;
}

export async function createCompositionTemplate(
  repo: EditionRepository, audit: AuditWriter, input: CreateCompositionTemplateDto, actor_id?: string,
) {
  const { visibility, owner_user_id, ...rest } = input;
  const payload = {
    ...rest,
    composition: {
      ...asObject(rest.composition),
      ...(visibility ? { visibility } : {}),
      ...(owner_user_id ? { owner_user_id } : {}),
    },
  };
  return auditResult(audit, 'composition-template.create', 'composition_template', await repo.createCompositionTemplate(payload), actor_id, { edition_id: input.edition_id });
}
export const getCompositionTemplate = (repo: EditionRepository, id: number) => repo.getCompositionTemplate(id);
export async function listCompositionTemplates(
  repo: EditionRepository, editionId: number, scope: 'private' | 'edition' | 'public' = 'edition',
) {
  const rows = await repo.listCompositionTemplates(editionId) as Array<{ composition?: Record<string, unknown>; isDefault?: boolean }>;
  return rows.filter((row) => compositionTemplateVisible({
    visibility: typeof row.composition?.visibility === 'string' ? row.composition.visibility : undefined,
    isDefault: row.isDefault,
  }, scope));
}
export async function listPublishedCompositionGallery(
  repo: EditionRepository,
  scope: CompositionGalleryScope = 'public',
  viewer_user_id?: number,
) {
  const rows = await repo.listCompositionTemplatesGlobal() as Array<{
    composition?: Record<string, unknown>; isDefault?: boolean;
  }>;
  return rows.filter((row) => compositionGalleryVisible({
    visibility: typeof row.composition?.visibility === 'string' ? row.composition.visibility : undefined,
    owner_user_id: typeof row.composition?.owner_user_id === 'number' ? row.composition.owner_user_id : undefined,
    isDefault: row.isDefault,
  }, scope, viewer_user_id));
}
export async function updateCompositionTemplate(
  repo: EditionRepository, audit: AuditWriter, id: number, input: UpdateCompositionTemplateDto, actor_id?: string,
) {
  const current = await repo.getCompositionTemplate(id) as { composition?: Record<string, unknown> } | undefined;
  if (!current) throw DomainError.notFound('Composition template not found');
  const { visibility, owner_user_id, composition, ...rest } = input;
  const payload = {
    ...rest,
    ...(composition !== undefined || visibility !== undefined || owner_user_id !== undefined ? {
      composition: {
        ...asObject(current.composition),
        ...asObject(composition),
        ...(visibility ? { visibility } : {}),
        ...(owner_user_id ? { owner_user_id } : {}),
      },
    } : {}),
  };
  return auditResult(audit, 'composition-template.update', 'composition_template', await repo.updateCompositionTemplate(id, payload), actor_id);
}
export async function deleteCompositionTemplate(repo: EditionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  return auditResult(audit, 'composition-template.delete', 'composition_template', await repo.deleteCompositionTemplate(id), actor_id);
}

export async function getStructure(repo: EditionRepository, id: number) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return readEditionSettings(row.edition.settings).structure
    ?? recomputeStructureFromRows(await repo.listPhases(id) as Record<string, unknown>[], await repo.listRoundsByEdition(id) as Record<string, unknown>[]);
}

export async function patchStructure(
  repo: EditionRepository, audit: AuditWriter, id: number, structure: Record<string, unknown>, actor_id?: string,
) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const prevStructure = asObject(readEditionSettings(row.edition.settings).structure);
  const merged = { ...prevStructure, ...structure };
  return mergeEditionSettings(repo, audit, id, { structure: merged }, actor_id);
}

/** Validate + merge `settings.match_rules` (editionMatchRulesSchema). */
export async function patchEditionMatchRules(
  repo: EditionRepository,
  audit: AuditWriter,
  id: number,
  match_rules: Record<string, unknown>,
  actor_id?: string,
) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const parsed = editionMatchRulesSchema.parse(match_rules);
  return mergeEditionSettings(repo, audit, id, { match_rules: parsed }, actor_id);
}

export async function recomputeStructure(repo: EditionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  const structure = recomputeStructureFromRows(
    await repo.listPhases(id) as Record<string, unknown>[],
    await repo.listRoundsByEdition(id) as Record<string, unknown>[],
  );
  await patchStructure(repo, audit, id, structure, actor_id);
  return structure;
}

export async function refreshEditionLifecycle(
  repo: EditionRepository,
  audit: AuditWriter,
  editionId?: number,
  now = new Date(),
  actor_id?: string,
  options: { persistJobRun?: boolean } = {},
) {
  const candidates = await repo.listLifecycleCandidates(editionId);
  const plan = planEditionLifecycle(candidates, {}, now);
  const advanced = [];
  const failed: number[] = [];
  for (const id of plan.toScreening) {
    try {
      advanced.push(await updateEditionStatus(repo, audit, id, 'screening', actor_id));
    } catch (error) {
      // One edition changed meanwhile must not hold back the rest; a single request still sees why.
      if (editionId !== undefined) throw error;
      failed.push(id);
    }
  }
  const output = {
    toScreening: plan.toScreening.filter((id) => !failed.includes(id)),
    ...(failed.length ? { failed } : {}),
    at: now.toISOString(),
  };
  const jobRun = options.persistJobRun === false
    ? undefined
    : await repo.recordLifecycleRefresh(editionId, output);
  return { jobRun, output, advanced };
}

export * from './site-pages.js';
export * from './site-templates.js';
