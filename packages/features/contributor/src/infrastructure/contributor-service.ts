import type { ContributorDto } from '@osutourney/contracts/platform-features';
import type { DbPair } from '@osutourney/database';
import { contributors } from '@osutourney/database/contributor';
import { asc, eq } from 'drizzle-orm';

/** Who did what; the actor comes from the request context. */
type AuditPort = (input: { action: string; entityType: string; entityId: string; after?: unknown }) => Promise<void>;

export class ContributorService {
  constructor(private readonly db: DbPair, private readonly audit: AuditPort) {}

  private async log<T extends { id: number }>(action: string, row: T | undefined): Promise<T | undefined> {
    if (row) await this.audit({ action: `contributor.${action}`, entityType: 'contributor', entityId: String(row.id), after: row });
    return row;
  }

  list(includeInactive = false) {
    const query = this.db.dbRead.select().from(contributors);
    return includeInactive
      ? query.orderBy(asc(contributors.sortOrder))
      : query.where(eq(contributors.active, true)).orderBy(asc(contributors.sortOrder));
  }

  async create(input: ContributorDto) {
    const [row] = await this.db.dbWrite.insert(contributors).values(input).returning();
    return this.log('create', row);
  }

  async update(id: number, input: Partial<ContributorDto>) {
    const [row] = await this.db.dbWrite.update(contributors).set({ ...input, updatedAt: new Date() })
      .where(eq(contributors.id, id)).returning();
    return this.log('update', row);
  }

  async delete(id: number) {
    const [row] = await this.db.dbWrite.delete(contributors).where(eq(contributors.id, id)).returning();
    return this.log('delete', row);
  }
}
