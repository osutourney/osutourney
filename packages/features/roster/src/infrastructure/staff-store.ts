import type { Database, DbPair } from '@osutourney/database';
import { staffMembers } from '@osutourney/database/roster';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { StaffStore } from '../stores.js';

async function updateMember(db: Pick<Database, 'update'>, id: number, patch: Partial<typeof staffMembers.$inferInsert>) {
  const [updated] = await db.update(staffMembers).set(patch).where(eq(staffMembers.id, id)).returning();
  return updated;
}

export function staffStore(db: DbPair): StaffStore {
  const memberOf = (editionId: number, userId: number) =>
    and(eq(staffMembers.edition_id, editionId), eq(staffMembers.user_id, userId));
  return {
    async member(id) {
      const [row] = await db.dbRead.select().from(staffMembers).where(eq(staffMembers.id, id)).limit(1);
      return row;
    },
    async memberOf(editionId, userId) {
      const [row] = await db.dbRead.select().from(staffMembers).where(memberOf(editionId, userId)).limit(1);
      return row;
    },
    async activeMemberOf(editionId, userId) {
      const [row] = await db.dbRead.select().from(staffMembers)
        .where(and(memberOf(editionId, userId), eq(staffMembers.active, true))).limit(1);
      return row;
    },
    members: (editionId) => db.dbRead.select({
      id: staffMembers.id,
      edition_id: staffMembers.edition_id,
      user_id: staffMembers.user_id,
      roles: staffMembers.roles,
      permissions: staffMembers.permissions,
      scopeType: staffMembers.scopeType,
      regionCodes: staffMembers.regionCodes,
      division_id: staffMembers.division_id,
      hostGuildId: staffMembers.hostGuildId,
      active: staffMembers.active,
      createdAt: staffMembers.createdAt,
      updatedAt: staffMembers.updatedAt,
    }).from(staffMembers)
      .where(eq(staffMembers.edition_id, editionId)).orderBy(asc(staffMembers.createdAt)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(staffMembers).values(values).returning();
      return created;
    },
    update: (id, patch) => updateMember(db.dbWrite, id, patch),
    async remove(id) {
      await db.dbWrite.delete(staffMembers).where(eq(staffMembers.id, id));
    },
    withHostLock: (editionId, work) => db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('edition-hosts'), ${editionId}::int)`);
      return work({
        activeMembers: (edition) => tx.select({ id: staffMembers.id, roles: staffMembers.roles })
          .from(staffMembers)
          .where(and(eq(staffMembers.edition_id, edition), eq(staffMembers.active, true))),
        update: (id, patch) => updateMember(tx, id, patch),
      });
    }),
  };
}
