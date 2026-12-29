/**
 * What the public can give feedback on: the wall of a tournament, its published mappools and its
 * editions. Reads only; who may write is decided by the caller.
 */
import { type CommunityOverview, type Rating } from '@osutourney/contracts/community';
import { resolveEditionModules } from '@osutourney/contracts/edition-modules';
import { editions, mappools, tournaments, type Database } from '@osutourney/database';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { CommunityService } from '../community-service.js';

export type FeedbackPlace = { tournamentId: number; editionId: number | null; editionStatus: string | null };

const communityOn = (settings: unknown, tournamentSettings: unknown) =>
  resolveEditionModules({ settings, tournament: { settings: tournamentSettings } }).community;

/** `null` when the public cannot see it: missing, inactive, unpublished, draft or switched off. */
export class FeedbackPlaces {
  constructor(private readonly db: Database) {}

  async tournament(id: number): Promise<FeedbackPlace | null> {
    const [row] = await this.db.select({ settings: tournaments.settings, active: tournaments.active })
      .from(tournaments).where(eq(tournaments.id, id)).limit(1);
    if (!row?.active || !communityOn(undefined, row.settings)) return null;
    const [latest] = await this.db.select({ id: editions.id, status: editions.status }).from(editions)
      .where(eq(editions.tournament_id, id)).orderBy(desc(editions.index)).limit(1);
    return { tournamentId: id, editionId: latest?.id ?? null, editionStatus: latest?.status ?? null };
  }

  async edition(id: number): Promise<FeedbackPlace | null> {
    const [row] = await this.db.select({
      tournamentId: tournaments.id, status: editions.status, settings: editions.settings,
      tournamentSettings: tournaments.settings, active: tournaments.active,
    }).from(editions).innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
      .where(eq(editions.id, id)).limit(1);
    if (!row?.active || row.status === 'draft' || !communityOn(row.settings, row.tournamentSettings)) return null;
    return { tournamentId: row.tournamentId, editionId: id, editionStatus: row.status };
  }

  async mappool(id: number): Promise<FeedbackPlace | null> {
    const [pool] = await this.db.select({ edition_id: mappools.edition_id, published: mappools.published })
      .from(mappools).where(eq(mappools.id, id)).limit(1);
    return pool?.published ? this.edition(pool.edition_id) : null;
  }

  async overview(tournamentId: number, community: CommunityService): Promise<CommunityOverview | null> {
    if (!await this.tournament(tournamentId)) return null;
    const [tournament] = await this.db.select({ settings: tournaments.settings }).from(tournaments)
      .where(eq(tournaments.id, tournamentId)).limit(1);
    // An edition that switched the module off takes no reviews, so it is not offered.
    const editionRows = (await this.db.select({
      id: editions.id, name: editions.name, status: editions.status, settings: editions.settings,
    }).from(editions)
      .where(and(eq(editions.tournament_id, tournamentId), ne(editions.status, 'draft')))
      .orderBy(desc(editions.index)))
      .filter((row) => communityOn(row.settings, tournament?.settings))
      .map(({ settings: _settings, ...row }) => row);
    const poolRows = await this.db.select({ id: mappools.id, name: mappools.name, edition_id: mappools.edition_id })
      .from(mappools).innerJoin(editions, eq(editions.id, mappools.edition_id))
      .where(and(eq(editions.tournament_id, tournamentId), ne(editions.status, 'draft'), eq(mappools.published, true)))
      .orderBy(desc(editions.index), asc(mappools.id));
    const open = new Set(editionRows.map((row) => row.id));
    const pools = poolRows.filter((row) => open.has(row.edition_id));
    const [editionRatings, poolRatings] = await Promise.all([
      community.ratings('edition_review', editionRows.map((row) => String(row.id))),
      community.ratings('mappool_review', pools.map((row) => String(row.id))),
    ]);
    const list = editionRows.map((row) => ({ ...row, rating: editionRatings.get(String(row.id))! }));
    return {
      rating: meanOfEditions(list.map((row) => row.rating)),
      editions: list,
      mappools: pools.map((row) => ({ ...row, rating: poolRatings.get(String(row.id))! })),
    };
  }
}

/** Each edition weighs the same, however many reviewed it. */
export function meanOfEditions(ratings: Rating[]): Rating {
  const rated = ratings.filter((rating) => rating.average != null);
  return {
    average: rated.length
      ? Math.round(rated.reduce((sum, rating) => sum + rating.average!, 0) / rated.length * 100) / 100
      : null,
    count: ratings.reduce((sum, rating) => sum + rating.count, 0),
  };
}
