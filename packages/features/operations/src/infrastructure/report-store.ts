import type { DbPair } from '@osutourney/database';
import { billingActions, entitlements } from '@osutourney/database/billing';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { platformMembers, platformRequests } from '@osutourney/database/operations';
import { tournaments } from '@osutourney/database/tournament';
import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { ReportStore, TournamentFilter, UserFilter } from '../stores.js';

function usersMatching({ q, osu }: UserFilter) {
  const filters = [];
  if (q) {
    const pattern = `%${q}%`;
    filters.push(or(
      ilike(users.username, pattern),
      ilike(users.discordId, pattern),
      ilike(users.osuId, pattern),
      sql`${users.id}::text ilike ${pattern}`,
    ));
  }
  if (osu === 'linked') filters.push(sql`(${users.osuId} is not null and ${users.osuId} <> '')`);
  if (osu === 'unlinked') filters.push(sql`(${users.osuId} is null or ${users.osuId} = '')`);
  return filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
}

function tournamentsMatching({ q, id }: TournamentFilter) {
  const filters = [];
  if (id) filters.push(sql`${tournaments.id}::text = ${id}`);
  if (q) filters.push(or(ilike(tournaments.name, `%${q}%`), ilike(tournaments.shortName, `%${q}%`), ilike(tournaments.main_guild_id, `%${q}%`)));
  return filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : and(...filters);
}

const editionsMatching = (q: string) => (q ? ilike(editions.name, `%${q}%`) : undefined);

const namedLike = (q: string) => (q
  ? or(ilike(users.username, `%${q}%`), ilike(users.discordId, `%${q}%`), ilike(users.osuId, `%${q}%`))
  : undefined);

export function reportStore(db: DbPair): ReportStore {
  return {
    async totals() {
      const [
        [tournamentCount], [editionCount], [requestCount], [memberCount],
        [userCount], [entitlementCount], [activeEntitlementCount], [billingActionCount],
      ] = await Promise.all([
        db.dbRead.select({ value: count() }).from(tournaments),
        db.dbRead.select({ value: count() }).from(editions),
        db.dbRead.select({ value: count() }).from(platformRequests)
          .where(eq(platformRequests.status, 'pending')),
        db.dbRead.select({ value: count() }).from(platformMembers)
          .where(eq(platformMembers.active, true)),
        db.dbRead.select({ value: count() }).from(users),
        db.dbRead.select({ value: count() }).from(entitlements),
        db.dbRead.select({ value: count() }).from(entitlements)
          .where(inArray(entitlements.status, ['active', 'grace'])),
        db.dbRead.select({ value: count() }).from(billingActions),
      ]);
      return {
        tournaments: tournamentCount?.value ?? 0,
        editions: editionCount?.value ?? 0,
        pendingRequests: requestCount?.value ?? 0,
        activeMembers: memberCount?.value ?? 0,
        users: userCount?.value ?? 0,
        entitlements: entitlementCount?.value ?? 0,
        activeEntitlements: activeEntitlementCount?.value ?? 0,
        billingActions: billingActionCount?.value ?? 0,
      };
    },
    users: () => db.dbRead.select().from(users).orderBy(desc(users.createdAt)),
    async countUsers(filter) {
      const [row] = await db.dbRead.select({ value: count() }).from(users).where(usersMatching(filter));
      return Number(row?.value ?? 0);
    },
    usersPage: (filter, { limit, offset }) => db.dbRead.select().from(users).where(usersMatching(filter))
      .orderBy(desc(users.createdAt)).limit(limit).offset(offset),
    payments: () => db.dbRead.select({
      action: billingActions,
      entitlement: entitlements,
    }).from(billingActions)
      .leftJoin(entitlements, eq(billingActions.entitlement_id, entitlements.id))
      .orderBy(desc(billingActions.createdAt)),
    findTournaments: (filter, { limit, offset }) => db.dbRead.select().from(tournaments)
      .where(tournamentsMatching(filter)).orderBy(desc(tournaments.createdAt)).limit(limit).offset(offset),
    allTournaments: (filter) => db.dbRead.select().from(tournaments)
      .where(tournamentsMatching(filter)).orderBy(desc(tournaments.createdAt)),
    async countTournaments(filter) {
      const [row] = await db.dbRead.select({ value: count() }).from(tournaments).where(tournamentsMatching(filter));
      return Number(row?.value ?? 0);
    },
    findEditions: (q, { limit, offset }) => db.dbRead.select().from(editions)
      .where(editionsMatching(q)).orderBy(desc(editions.createdAt)).limit(limit).offset(offset),
    async countEditions(q) {
      const [row] = await db.dbRead.select({ value: count() }).from(editions).where(editionsMatching(q));
      return Number(row?.value ?? 0);
    },
    findUsers: (q, { limit, offset }) => db.dbRead.select().from(users)
      .where(namedLike(q)).orderBy(desc(users.createdAt)).limit(limit).offset(offset),
    async countFoundUsers(q) {
      const [row] = await db.dbRead.select({ value: count() }).from(users).where(namedLike(q));
      return Number(row?.value ?? 0);
    },
    serverEntitlements(q) {
      const filters = [sql`${entitlements.guild_id} is not null`];
      if (q) filters.push(ilike(entitlements.guild_id, `%${q}%`));
      return db.dbRead.select().from(entitlements)
        .where(and(...filters))
        .orderBy(desc(entitlements.updatedAt));
    },
  };
}
