import { DomainError } from '@osutourney/domain-kit';
import type { AuditRecorder } from '@osutourney/audit';
import type { UpsertPlacementDto } from '@osutourney/contracts';
import {
  divisions,
  editionPlacements,
  editions,
  teams,
  type DbPair,
} from '@osutourney/database';
import { and, asc, eq } from 'drizzle-orm';

type JsonObject = Record<string, unknown>;
type DivisionRow = typeof divisions.$inferSelect;
type PlacementRow = typeof editionPlacements.$inferSelect;

type LadderConfig = {
  promoteCount: number;
  relegateCount: number;
  repechagePromoteCount: number;
  repechageRelegateCount: number;
  repechageMode: 'none';
};

export type LadderBoardTeam = {
  id: number;
  franchise_id: number;
  name: string;
  logo_url: string | null;
  position: number | null;
  points: number;
  /** Legacy read-compatibility fields: V1 never computes or applies movements. */
  movement_type: null;
  movement_reason: null;
  allowed_moves: never[];
};

export type LadderBoardDivision = {
  id: number;
  name: string;
  code: string | null;
  color: string | null;
  level: number;
  sort_order: number;
  capacity: number | null;
  /** Legacy read-compatibility settings; all movement counts are zero. */
  ladder: LadderConfig;
  teams: LadderBoardTeam[];
};

export type LadderBoard = {
  edition_id: number;
  tournament_id: number;
  divisions: LadderBoardDivision[];
  /** Legacy read-compatibility field; V1 has no movement records. */
  movements: never[];
};

export class LadderError extends DomainError {
  constructor(message: string, code = 'LADDER_ERROR') {
    super(message, code === 'NOT_FOUND' ? 'not_found' : 'invalid', code);
    this.name = 'LadderError';
  }
}

export class LadderService {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
  ) {}

  async upsertPlacement(input: UpsertPlacementDto) {
    const [team] = await this.db.dbRead.select().from(teams).where(eq(teams.id, input.team_id)).limit(1);
    if (!team) throw new LadderError('Team not found', 'NOT_FOUND');
    if (team.edition_id !== input.edition_id) throw new LadderError('Team belongs to another edition', 'EDITION_MISMATCH');
    const [placement] = await this.db.dbWrite.insert(editionPlacements).values(input)
      .onConflictDoUpdate({
        target: [editionPlacements.edition_id, editionPlacements.team_id],
        set: {
          division_id: input.division_id,
          position: input.position,
          points: input.points,
          metadata: input.metadata ?? {},
          updatedAt: new Date(),
        },
      }).returning();
    if (!placement) throw new LadderError('Placement could not be saved');
    await this.audit({
      action: 'placement.upsert',
      entityType: 'edition_placement',
      entityId: String(placement.id),
      after: placement,
    });
    return placement;
  }

  listStandings(edition_id: number, division_id: number) {
    return this.db.dbRead.select({ placement: editionPlacements, team: teams })
      .from(editionPlacements)
      .innerJoin(teams, eq(editionPlacements.team_id, teams.id))
      .where(and(eq(editionPlacements.edition_id, edition_id), eq(editionPlacements.division_id, division_id)))
      .orderBy(asc(editionPlacements.createdAt));
  }

  /**
   * Read-only standings board. Divisions are edition-owned, so every position
   * stays in its own division; no promotion, relegation or playoff materialisation.
   */
  async listLadderBoard(edition_id: number): Promise<LadderBoard> {
    const [edition] = await this.db.dbRead.select().from(editions)
      .where(eq(editions.id, edition_id)).limit(1);
    if (!edition) throw new LadderError('Edition not found', 'NOT_FOUND');

    const divisionRows = await this.db.dbRead.select().from(divisions)
      .where(and(eq(divisions.edition_id, edition_id), eq(divisions.active, true)));
    const ordered = orderDivisions(divisionRows);

    const placementRows = await this.db.dbRead.select({ placement: editionPlacements, team: teams })
      .from(editionPlacements)
      .innerJoin(teams, eq(editionPlacements.team_id, teams.id))
      .where(eq(editionPlacements.edition_id, edition_id));

    const byDivision = new Map<number, LadderBoardTeam[]>();
    for (const row of placementRows) {
      const boardTeam: LadderBoardTeam = {
        id: row.team.id,
        franchise_id: row.team.franchise_id,
        name: row.team.name,
        logo_url: row.team.logoUrl,
        position: row.placement.position,
        points: row.placement.points,
        movement_type: null,
        movement_reason: null,
        allowed_moves: [],
      };
      const list = byDivision.get(row.placement.division_id) ?? [];
      list.push(boardTeam);
      byDivision.set(row.placement.division_id, list);
    }

    const boardDivisions: LadderBoardDivision[] = ordered.map((division) => {
      const settings = asObject(division.settings);
      return {
        id: division.id,
        name: division.name,
        code: typeof settings.code === 'string' ? settings.code : null,
        color: division.color,
        level: divisionLevel(division),
        sort_order: sortOrderOf(division),
        capacity: positiveInt(settings.capacity),
        ladder: zeroedLadderConfig(),
        teams: (byDivision.get(division.id) ?? []).sort((a, b) =>
          (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER)
          || a.name.localeCompare(b.name)),
      };
    });

    return {
      edition_id: edition.id,
      tournament_id: edition.tournament_id,
      divisions: boardDivisions,
      movements: [],
    };
  }
}

function asObject(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}

function zeroedLadderConfig(): LadderConfig {
  return {
    promoteCount: 0,
    relegateCount: 0,
    repechagePromoteCount: 0,
    repechageRelegateCount: 0,
    repechageMode: 'none',
  };
}

function divisionLevel(division: Pick<DivisionRow, 'settings'>): number {
  const settings = asObject(division.settings);
  return positiveInt(settings.level ?? (typeof settings.sortOrder === 'number' ? settings.sortOrder + 1 : 1)) ?? 1;
}

function sortOrderOf(division: Pick<DivisionRow, 'settings'>): number {
  const settings = asObject(division.settings);
  const parsed = Number(settings.sortOrder ?? divisionLevel(division) - 1);
  return Number.isFinite(parsed) ? parsed : 0;
}

function orderDivisions(divisions: DivisionRow[]): DivisionRow[] {
  return [...divisions].sort((a, b) =>
    divisionLevel(a) - divisionLevel(b)
    || sortOrderOf(a) - sortOrderOf(b)
    || a.name.localeCompare(b.name));
}
