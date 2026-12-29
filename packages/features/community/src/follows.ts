/** Following a team, a player or a match. */
import type { FollowTarget } from '@osutourney/contracts/community';
import { editions, followStates, follows, matches, teams, users, type DbPair } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, asc, eq } from 'drizzle-orm';
import { itemsFor, teamsOfUsers } from './infrastructure/follow-items.js';

export class FollowService {
  constructor(private readonly db: DbPair) {}

  async list(userId: number): Promise<FollowTarget[]> {
    const rows = await this.db.dbRead.select({ type: follows.targetType, id: follows.target_id }).from(follows)
      .where(eq(follows.user_id, userId)).orderBy(asc(follows.id));
    return rows as FollowTarget[];
  }

  /** What is already set or played is noted as known: a new follower is only told what changes. */
  async follow(userId: number, target: FollowTarget) {
    await this.assertExists(target);
    const added = await this.db.dbWrite.insert(follows)
      .values({ user_id: userId, targetType: target.type, target_id: target.id })
      .onConflictDoNothing().returning({ id: follows.id });
    if (!added.length) return target;
    const teamIds = target.type === 'team' ? [target.id]
      : target.type === 'player' ? (await teamsOfUsers(this.db.dbWrite, [target.id])).get(target.id) ?? []
      : [];
    for (const item of await itemsFor(this.db.dbWrite, teamIds, target.type === 'match' ? [target.id] : [])) {
      const known = { scheduledAt: item.scheduledAt, resultSent: item.finished };
      await this.db.dbWrite.insert(followStates).values({ user_id: userId, itemKey: item.key, ...known })
        .onConflictDoUpdate({ target: [followStates.user_id, followStates.itemKey], set: known });
    }
    return target;
  }

  async unfollow(userId: number, target: FollowTarget) {
    await this.db.dbWrite.delete(follows).where(and(
      eq(follows.user_id, userId), eq(follows.targetType, target.type), eq(follows.target_id, target.id),
    ));
    return target;
  }

  private async assertExists(target: FollowTarget) {
    if (target.type === 'player') {
      const [user] = await this.db.dbRead.select({ id: users.id }).from(users).where(eq(users.id, target.id)).limit(1);
      if (!user) throw DomainError.notFound('Player not found');
      return;
    }
    const table = target.type === 'team' ? teams : matches;
    const [row] = await this.db.dbRead.select({ status: editions.status }).from(table)
      .innerJoin(editions, eq(editions.id, table.edition_id)).where(eq(table.id, target.id)).limit(1);
    if (!row || row.status === 'draft') throw DomainError.notFound(`${target.type === 'team' ? 'Team' : 'Match'} not found`);
  }
}
