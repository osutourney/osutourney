import type { ContributorDto } from '@osutourney/contracts';
import { contributors, type DbPair } from '@osutourney/database';
import { asc, eq } from 'drizzle-orm';

export class ContributorService {
  constructor(private readonly db: DbPair) {}

  list(includeInactive = false) {
    const query = this.db.dbRead.select().from(contributors);
    return includeInactive
      ? query.orderBy(asc(contributors.sortOrder))
      : query.where(eq(contributors.active, true)).orderBy(asc(contributors.sortOrder));
  }

  async create(input: ContributorDto) {
    const [row] = await this.db.dbWrite.insert(contributors).values(input).returning();
    return row;
  }

  async update(id: number, input: Partial<ContributorDto>) {
    const [row] = await this.db.dbWrite.update(contributors).set({ ...input, updatedAt: new Date() })
      .where(eq(contributors.id, id)).returning();
    return row;
  }

  delete(id: number) {
    return this.db.dbWrite.delete(contributors).where(eq(contributors.id, id)).returning();
  }
}
