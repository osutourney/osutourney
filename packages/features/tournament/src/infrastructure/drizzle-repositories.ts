import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database } from '@osutourney/database';
import { divisions, tournaments } from '@osutourney/database/tournament';
import type { CreateTournamentDto, UpdateTournamentDto } from '@osutourney/contracts/dashboard';
import type { DivisionRepository, DivisionRow, TournamentRepository } from '../domain/index.js';

type DivisionInsert = Parameters<DivisionRepository['create']>[0];
type DivisionUpdate = Parameters<DivisionRepository['update']>[1];

export class DrizzleTournamentRepository implements TournamentRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}
  async create(input: CreateTournamentDto & { ownerUserId: number | null }) { return this.one(this.dbWrite.insert(tournaments).values(input).returning()); }
  async get(id: number) { return this.one(this.dbRead.select().from(tournaments).where(eq(tournaments.id, id)).limit(1)); }
  async listByGuild(guildId: string) { return this.dbRead.select().from(tournaments).where(eq(tournaments.main_guild_id, guildId)); }
  async update(id: number, input: UpdateTournamentDto) { return this.one(this.dbWrite.update(tournaments).set(input).where(eq(tournaments.id, id)).returning()); }
  async delete(id: number) { return this.one(this.dbWrite.delete(tournaments).where(eq(tournaments.id, id)).returning()); }
  private async one<T>(query: Promise<T[]>): Promise<T | undefined> { return (await query)[0]; }
}

export class DrizzleDivisionRepository implements DivisionRepository {
  constructor(
    private readonly dbRead: Database,
    private readonly dbWrite: Database,
    private readonly editionStatus: (editionId: number) => Promise<string | undefined>,
  ) {}
  async create(input: DivisionInsert) { return this.one(this.dbWrite.insert(divisions).values(input).returning()) as Promise<DivisionRow | undefined>; }
  async get(id: number) {
    return this.one(this.dbRead.select().from(divisions).where(eq(divisions.id, id)).limit(1)) as Promise<DivisionRow | undefined>;
  }
  async listByEdition(editionId: number) {
    return this.dbRead.select().from(divisions).where(eq(divisions.edition_id, editionId))
      .orderBy(
        asc(sql`coalesce((${divisions.settings}->>'level')::int, (${divisions.settings}->>'sortOrder')::int, 2147483647)`),
        asc(divisions.createdAt),
      ) as Promise<DivisionRow[]>;
  }
  async findDefault(editionId: number) {
    const rows = await this.listByEdition(editionId);
    return rows.find((row) => row.settings?.isDefault === true);
  }
  async update(id: number, input: DivisionUpdate) {
    return this.one(this.dbWrite.update(divisions).set(input).where(eq(divisions.id, id)).returning()) as Promise<DivisionRow | undefined>;
  }
  async isEditionUnderway(editionId: number) {
    return ['active', 'completed', 'archived'].includes(await this.editionStatus(editionId) ?? '');
  }
  async delete(id: number) {
    return this.one(this.dbWrite.delete(divisions).where(eq(divisions.id, id)).returning()) as Promise<DivisionRow | undefined>;
  }
  async reorder(editionId: number, ids: number[]) {
    for (const [sortOrder, id] of ids.entries()) {
      const level = sortOrder + 1;
      await this.dbWrite.update(divisions).set({
        settings: sql`coalesce(${divisions.settings}, '{}'::jsonb) || jsonb_build_object('sortOrder', ${sortOrder}::int, 'level', ${level}::int)`,
      }).where(and(eq(divisions.id, id), eq(divisions.edition_id, editionId)));
    }
  }
  private async one<T>(query: Promise<T[]>): Promise<T | undefined> { return (await query)[0]; }
}

/** Callers get the port, never the class. */
export function createTournamentRepository(...args: ConstructorParameters<typeof DrizzleTournamentRepository>): TournamentRepository {
  return new DrizzleTournamentRepository(...args);
}

/** Callers get the port, never the class. */
export function createDivisionRepository(...args: ConstructorParameters<typeof DrizzleDivisionRepository>): DivisionRepository {
  return new DrizzleDivisionRepository(...args);
}
