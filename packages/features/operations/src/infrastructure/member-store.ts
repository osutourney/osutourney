import { isUniqueViolation, type DbPair } from '@osutourney/database';
import { users } from '@osutourney/database/identity';
import { platformMembers } from '@osutourney/database/operations';
import { and, eq, ne } from 'drizzle-orm';
import type { MemberStore } from '../stores.js';

export function memberStore(db: DbPair): MemberStore {
  return {
    members: () => db.dbRead.select({
      member: platformMembers,
      username: users.username,
      discordId: users.discordId,
    }).from(platformMembers).leftJoin(users, eq(platformMembers.user_id, users.id)),
    async member(id) {
      const [member] = await db.dbWrite.select().from(platformMembers).where(eq(platformMembers.id, id)).limit(1);
      return member;
    },
    async activeMemberOf(userId) {
      const [member] = await db.dbRead.select().from(platformMembers)
        .where(and(eq(platformMembers.user_id, userId), eq(platformMembers.active, true))).limit(1);
      return member;
    },
    async hasOtherOwner(id) {
      const [other] = await db.dbWrite.select({ id: platformMembers.id }).from(platformMembers).where(and(
        eq(platformMembers.role, 'owner'), eq(platformMembers.active, true), ne(platformMembers.id, id),
      )).limit(1);
      return Boolean(other);
    },
    async insertMember(values) {
      try {
        const [row] = await db.dbWrite.insert(platformMembers).values(values).returning();
        return row;
      } catch (error) {
        if (isUniqueViolation(error)) return 'taken';
        throw error;
      }
    },
    async updateMember(id, patch) {
      const [row] = await db.dbWrite.update(platformMembers).set(patch).where(eq(platformMembers.id, id)).returning();
      return row;
    },
    async deleteMember(id) {
      const [row] = await db.dbWrite.delete(platformMembers).where(eq(platformMembers.id, id)).returning();
      return row;
    },
  };
}
