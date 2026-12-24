import type { AuditWriter } from '@osutourney/audit';
import {
  bracketRoundCodes,
  groupStageTotals,
  inheritStageSettings,
  isLosersRoundCode,
  normalizeEnabledRoundCodes,
  planDivisionRounds,
  readGroupStageConfig,
  type PlannedRound,
  type RoundCode,
} from '@osutourney/contracts';
import {
  bracketNodes, brackets, divisions, editions, lobbies, mappools, matches, phases, rounds, type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray, isNotNull, ne, or } from 'drizzle-orm';
import { deriveRoundStatus } from '../domain/round-status.js';
import { bracketHasProgress, removeBracket, syncEditionBrackets } from './bracket-generator.js';
import { roundEditionScope } from './edition-scope.js';
import { syncGroupStages } from './group-stage.js';
import { syncQualifierRounds } from './qualifier-round.js';
import { sameJson } from './round-helpers.js';
import { DomainError } from '@osutourney/domain-kit';

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Prefer the division's own round plan; fall back to legacy edition structure + capacity. */
function planForDivision(division: {
  capacity: number | null;
  settings: unknown;
}, editionSettings: unknown): PlannedRound[] {
  const settings = asObject(division.settings);
  const bracketType = settings.bracketType === 'double' ? 'double' : 'single';
  const enabledCodes = normalizeEnabledRoundCodes(settings.enabledRoundCodes);
  if (enabledCodes.length > 0) {
    const groups = enabledCodes.includes('groups') ? readGroupStageConfig(settings) : null;
    return planDivisionRounds({
      enabledCodes,
      bracketType,
      losersEntrants: groups ? groupStageTotals(groups, bracketType === 'double').losers : 0,
    });
  }

  const structure = asObject(asObject(editionSettings).structure);
  const legacy: RoundCode[] = [];
  if (structure.hasQualifiers === true) legacy.push('qualifiers');
  if (structure.hasGroups === true) legacy.push('groups');
  legacy.push(...bracketRoundCodes(division.capacity));
  return planDivisionRounds({
    enabledCodes: legacy,
    bracketType: structure.bracketType === 'double' ? 'double' : bracketType,
  });
}

/**
 * Applies the derived status (dates + edition state) to every round of the given
 * edition, or of every active edition. Returns the editions that changed.
 */
export async function syncRoundStatuses(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  options: { editionId?: number; now?: Date } = {},
): Promise<{ changed: number; editionIds: number[] }> {
  const now = options.now ?? new Date();
  const editionRows = options.editionId != null
    ? await dbRead.select({ id: editions.id, status: editions.status }).from(editions)
      .where(eq(editions.id, options.editionId))
    : await dbRead.select({ id: editions.id, status: editions.status }).from(editions)
      .where(eq(editions.status, 'active'));

  let changed = 0;
  const touched: number[] = [];
  for (const edition of editionRows) {
    const roundRows = await dbRead.select({ round: rounds })
      .from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(roundEditionScope(edition.id));
    let editionChanged = 0;
    for (const { round } of roundRows) {
      const settings = asObject(round.settings);
      const next = deriveRoundStatus(round, edition.status, now);
      if (settings.status === next) continue;
      await dbWrite.update(rounds)
        .set({ settings: { ...settings, status: next }, updatedAt: new Date() })
        .where(eq(rounds.id, round.id));
      editionChanged += 1;
    }
    if (editionChanged > 0) {
      changed += editionChanged;
      touched.push(edition.id);
      await audit({
        action: 'round.status-sync',
        entityType: 'edition',
        entityId: String(edition.id),
        after: { changed: editionChanged, editionStatus: edition.status },
      });
    }
  }
  return { changed, editionIds: touched };
}

type StageRound = {
  id: number;
  name: string;
  division_id: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  settings: unknown;
};

/**
 * What each losers round must store so it is played with the mappool, rules and dates
 * of its winners stage. Only rounds that differ are returned.
 */
export function planStageInheritance(
  roundRows: StageRound[],
  /** Legacy pools linked by `mappools.round_id` instead of the round settings. */
  legacyPoolByRound: ReadonlyMap<number, number> = new Map(),
): Array<{ id: number; startsAt: Date | null; endsAt: Date | null; settings: Record<string, unknown> }> {
  const patches: ReturnType<typeof planStageInheritance> = [];
  for (const round of roundRows) {
    const settings = asObject(round.settings);
    if (typeof settings.stageCode !== 'string') continue;
    const stage = roundRows.find((other) =>
      other.id !== round.id
      && other.division_id === round.division_id
      && asObject(other.settings).code === settings.stageCode);
    if (!stage) continue;
    const stageSettings = { ...asObject(stage.settings) };
    const legacyPool = legacyPoolByRound.get(stage.id);
    if (stageSettings.mappool_id == null && stageSettings.mappoolId == null && legacyPool != null) {
      stageSettings.mappool_id = legacyPool;
    }
    const next = inheritStageSettings(settings, stageSettings);
    if (!next) continue;
    const sameDates = round.startsAt?.getTime() === stage.startsAt?.getTime()
      && round.endsAt?.getTime() === stage.endsAt?.getTime();
    if (sameDates && sameJson(settings, next)) continue;
    patches.push({ id: round.id, startsAt: stage.startsAt, endsAt: stage.endsAt, settings: next });
  }
  return patches;
}

/** Copies the winners stage onto the losers rounds that follow it. */
export async function syncLosersStages(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
): Promise<{ changed: number }> {
  const rows = (await dbRead.select({ round: rounds })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(roundEditionScope(editionId))).map((row) => row.round);
  if (!rows.some((round) => typeof asObject(round.settings).stageCode === 'string')) return { changed: 0 };

  const pools = await dbRead.select({ id: mappools.id, round_id: mappools.round_id })
    .from(mappools)
    .where(and(isNotNull(mappools.round_id), inArray(mappools.round_id, rows.map((round) => round.id))));
  const legacyPools = new Map(pools.flatMap((pool) => pool.round_id == null ? [] : [[pool.round_id, pool.id] as const]));

  const patches = planStageInheritance(rows, legacyPools);
  for (const { id, ...values } of patches) {
    await dbWrite.update(rounds).set({ ...values, updatedAt: new Date() }).where(eq(rounds.id, id));
  }
  if (patches.length > 0) {
    await audit({
      action: 'round.stage-sync',
      entityType: 'edition',
      entityId: String(editionId),
      after: { round_ids: patches.map((patch) => patch.id) },
    });
  }
  return { changed: patches.length };
}

/**
 * Losers rounds created before stages existed: link them to their stage. Rounds that
 * already have their own mappool, dates or rules keep them (`stageOverride`).
 */
export function adoptStage(
  round: { name: string; startsAt: Date | null; endsAt: Date | null; settings: unknown },
  planned: PlannedRound,
): { name: string; settings: Record<string, unknown> } | null {
  const settings = asObject(round.settings);
  if (!isLosersRoundCode(String(settings.code ?? ''))) return null;
  const name = /^losers round \d+$/i.test(round.name) || typeof settings.stageCode === 'string'
    ? planned.name
    : round.name;
  if (settings.stageCode === planned.settings.stageCode && name === round.name) return null;
  const known = new Set([...Object.keys(planned.settings), 'status', 'statsVisibility', 'stageOverride']);
  const customized = settings.stageCode === undefined
    && (round.startsAt != null || round.endsAt != null || Object.keys(settings).some((key) => !known.has(key)));
  return {
    name,
    settings: {
      ...settings,
      stageCode: planned.settings.stageCode,
      ...(customized ? { stageOverride: true } : {}),
    },
  };
}

/**
 * Rounds of a previous format: the planner made them and the enabled codes no longer ask for
 * them. The ones staff gave a mappool or dates are kept; losers rounds only copy theirs.
 */
export function staleRounds<T extends StageRound>(
  existing: readonly T[],
  plan: readonly PlannedRound[],
  legacyPools: ReadonlySet<number> = new Set(),
): T[] {
  const planned = new Set(plan.map((round) => round.settings.code));
  return existing.filter((round) => {
    const settings = asObject(round.settings);
    const code = String(settings.code ?? '');
    if (planned.has(code)) return false;
    if (isLosersRoundCode(code)) return settings.stageOverride !== true;
    return normalizeEnabledRoundCodes([code]).length > 0
      && settings.mappool_id == null && settings.mappoolId == null && !legacyPools.has(round.id)
      && round.startsAt == null && round.endsAt == null;
  });
}

/** Deletes the stale rounds nothing was scheduled or played in, with their generated groups. */
async function removeStaleRounds(
  dbRead: Database,
  dbWrite: Database,
  editionId: number,
  existing: Array<typeof rounds.$inferSelect>,
  plan: PlannedRound[],
): Promise<number[]> {
  if (staleRounds(existing, plan).length === 0) return [];
  const pools = await dbRead.select({ round_id: mappools.round_id }).from(mappools)
    .where(inArray(mappools.round_id, existing.map((round) => round.id)));
  const stale = staleRounds(existing, plan, new Set(pools.flatMap((pool) => pool.round_id ?? [])));
  const lobbyRows = await dbRead.select().from(lobbies).where(eq(lobbies.edition_id, editionId));
  const removed: number[] = [];
  for (const round of stale) {
    if (lobbyRows.some((lobby) => lobby.round_id === round.id && (lobby.status !== 'scheduled' || lobby.scheduledAt))) continue;
    const nodes = await dbRead.select({ bracket_id: bracketNodes.bracket_id, type: brackets.type }).from(bracketNodes)
      .innerJoin(brackets, eq(brackets.id, bracketNodes.bracket_id))
      .where(eq(bracketNodes.round_id, round.id));
    const played = await dbRead.select({ id: matches.id }).from(matches).where(and(
      eq(matches.round_id, round.id),
      or(ne(matches.status, 'scheduled'), isNotNull(matches.scheduledAt), isNotNull(matches.winner_team_id)),
    )).limit(1);
    if (played.length > 0) continue;
    const bracketIds = [...new Set(nodes.map((node) => node.bracket_id))];
    // One started match freezes the whole tree, so its rounds stay with it.
    const started = await Promise.all(bracketIds.map((id) => bracketHasProgress(dbRead, id, lobbyRows)));
    if (started.some(Boolean)) continue;
    // The elimination tree is rebuilt by the next sync; nothing else would remove the groups.
    for (const id of new Set(nodes.filter((node) => node.type === 'group').map((node) => node.bracket_id))) {
      await removeBracket(dbWrite, id, lobbyRows, { matches: true });
    }
    await dbWrite.delete(rounds).where(eq(rounds.id, round.id));
    removed.push(round.id);
  }
  return removed;
}

/**
 * Creates the rounds a division is missing from its enabled codes, removes the untouched ones
 * of a previous format and puts every round of the division in plan order.
 */
export async function ensureDivisionRounds(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  divisionId: number,
): Promise<{ created: number; removed: number }> {
  const division = (await dbRead.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1))[0];
  if (!division) throw DomainError.notFound('Division not found');
  const edition = (await dbRead.select().from(editions).where(eq(editions.id, division.edition_id)).limit(1))[0];
  if (!edition) throw DomainError.notFound('Edition not found');

  const plan = planForDivision(division, edition.settings);

  const stored = await dbRead.select().from(rounds)
    .where(eq(rounds.division_id, divisionId))
    .orderBy(asc(rounds.index));
  // Only an explicit choice of rounds can leave some of them behind.
  const explicit = normalizeEnabledRoundCodes(asObject(division.settings).enabledRoundCodes).length > 0;
  const removed = explicit ? await removeStaleRounds(dbRead, dbWrite, division.edition_id, stored, plan) : [];
  const existing = stored.filter((round) => !removed.includes(round.id));

  const matches = (round: { name: string; settings: unknown }, planned: PlannedRound) => {
    const code = planned.settings.code;
    return code !== undefined
      ? asObject(round.settings).code === code
      : round.name === planned.name;
  };

  const claimed = new Set<number>();
  const ordered: Array<{ existingId: number | null; planned: PlannedRound | null }> = [];
  for (const planned of plan) {
    const found = existing.find((round) => !claimed.has(round.id) && matches(round, planned));
    if (found) {
      claimed.add(found.id);
      const adopted = adoptStage(found, planned);
      if (adopted) {
        await dbWrite.update(rounds).set({ ...adopted, updatedAt: new Date() }).where(eq(rounds.id, found.id));
      }
    }
    ordered.push({ existingId: found?.id ?? null, planned: found ? null : planned });
  }
  // Rounds staff added by hand keep their relative order after the planned ones.
  for (const round of existing) {
    if (!claimed.has(round.id)) ordered.push({ existingId: round.id, planned: null });
  }

  let created = 0;
  for (let position = 0; position < ordered.length; position += 1) {
    const entry = ordered[position]!;
    if (entry.existingId == null && entry.planned) {
      await dbWrite.insert(rounds).values({
        division_id: divisionId,
        index: position,
        name: entry.planned.name,
        settings: entry.planned.settings,
      });
      created += 1;
      continue;
    }
    const current = existing.find((round) => round.id === entry.existingId);
    if (current && current.index !== position) {
      await dbWrite.update(rounds).set({ index: position, updatedAt: new Date() }).where(eq(rounds.id, current.id));
    }
  }

  if (created > 0 || removed.length > 0) {
    await audit({
      action: 'division.rounds-ensure',
      entityType: 'division',
      entityId: String(divisionId),
      after: { created, removed },
    });
  }
  return { created, removed: removed.length };
}

/** Same as `ensureDivisionRounds` for every division of an edition. */
export async function ensureEditionRounds(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
): Promise<{ created: number }> {
  const rows = await dbRead.select({ id: divisions.id }).from(divisions)
    .where(eq(divisions.edition_id, editionId))
    .orderBy(asc(divisions.id));
  let created = 0;
  for (const row of rows) {
    created += (await ensureDivisionRounds(dbRead, dbWrite, audit, row.id)).created;
  }
  return { created };
}

/**
 * Rounds first, then qualifier seeds, groups and brackets: new rounds, changed dates, new
 * scores or new teams all end up as an up-to-date tree without anyone pressing a button.
 */
export async function refreshEditionCompetition(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
  now: Date = new Date(),
): Promise<void> {
  await syncLosersStages(dbRead, dbWrite, audit, editionId);
  await syncRoundStatuses(dbRead, dbWrite, audit, { editionId, now });
  await syncQualifierRounds(dbRead, dbWrite, audit, editionId);
  await syncGroupStages(dbRead, dbWrite, audit, editionId);
  await syncEditionBrackets(dbRead, dbWrite, audit, editionId);
}

/** Scheduled pass for the worker: every active edition follows its dates. */
export async function runCompetitionAutomation(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  now: Date = new Date(),
  onError: (editionId: number, error: unknown) => void = () => undefined,
): Promise<{ editions: number }> {
  const active = await dbRead.select({ id: editions.id }).from(editions).where(eq(editions.status, 'active'));
  for (const edition of active) {
    try {
      await refreshEditionCompetition(dbRead, dbWrite, audit, edition.id, now);
    } catch (error) {
      onError(edition.id, error);
    }
  }
  return { editions: active.length };
}
