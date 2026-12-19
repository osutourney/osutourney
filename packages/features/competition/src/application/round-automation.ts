import type { AuditWriter } from '@osutourney/audit';
import {
  bracketRoundCodes,
  normalizeEnabledRoundCodes,
  planDivisionRounds,
  type PlannedRound,
  type RoundCode,
} from '@osutourney/contracts';
import { divisions, editions, phases, rounds, type Database } from '@osutourney/database';
import { asc, eq } from 'drizzle-orm';
import { deriveRoundStatus } from '../domain/round-status.js';
import { syncEditionBrackets } from './bracket-generator.js';
import { roundEditionScope } from './edition-scope.js';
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
    return planDivisionRounds({ enabledCodes, bracketType });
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

/**
 * Creates the rounds a division is missing from its enabled codes and puts every
 * round of the division in plan order.
 */
export async function ensureDivisionRounds(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  divisionId: number,
): Promise<{ created: number }> {
  const division = (await dbRead.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1))[0];
  if (!division) throw DomainError.notFound('Division not found');
  const edition = (await dbRead.select().from(editions).where(eq(editions.id, division.edition_id)).limit(1))[0];
  if (!edition) throw DomainError.notFound('Edition not found');

  const plan = planForDivision(division, edition.settings);

  const existing = await dbRead.select().from(rounds)
    .where(eq(rounds.division_id, divisionId))
    .orderBy(asc(rounds.index));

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
    if (found) claimed.add(found.id);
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

  if (created > 0) {
    await audit({
      action: 'division.rounds-ensure',
      entityType: 'division',
      entityId: String(divisionId),
      after: { created },
    });
  }
  return { created };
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
 * Rounds first, then brackets: new rounds, changed dates or new teams all end up as
 * an up-to-date tree without anyone pressing a button.
 */
export async function refreshEditionCompetition(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
  now: Date = new Date(),
): Promise<void> {
  await syncRoundStatuses(dbRead, dbWrite, audit, { editionId, now });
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
