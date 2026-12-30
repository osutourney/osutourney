/**
 * What the public can give feedback on: the wall of a tournament, its published mappools and its
 * editions. Reads only; who may write is decided by the caller.
 */
import { type CommunityOverview, type Rating } from '@osutourney/contracts/community';
import { resolveEditionModules } from '@osutourney/contracts/edition-modules';
import type { CommunitySources } from '../../domain/sources.js';
import type { CommunityService } from '../threads/community-service.js';

export type FeedbackPlace = { tournamentId: number; editionId: number | null; editionStatus: string | null };

const communityOn = (settings: unknown, tournamentSettings: unknown) =>
  resolveEditionModules({ settings, tournament: { settings: tournamentSettings } }).community;

/** `null` when the public cannot see it: missing, inactive, unpublished, draft or switched off. */
export class FeedbackPlaces {
  constructor(private readonly sources: CommunitySources) {}

  async tournament(id: number): Promise<FeedbackPlace | null> {
    const [row] = await this.sources.tournaments([id]);
    if (!row?.active || !communityOn(undefined, row.settings)) return null;
    const [latest] = await this.sources.editionsOfTournament(id);
    return { tournamentId: id, editionId: latest?.id ?? null, editionStatus: latest?.status ?? null };
  }

  async edition(id: number): Promise<FeedbackPlace | null> {
    const row = await this.sources.edition(id);
    const [tournament] = row ? await this.sources.tournaments([row.tournament_id]) : [];
    if (!row || !tournament?.active || row.status === 'draft' || !communityOn(row.settings, tournament.settings)) return null;
    return { tournamentId: tournament.id, editionId: id, editionStatus: row.status };
  }

  async mappool(id: number): Promise<FeedbackPlace | null> {
    const pool = await this.sources.pool(id);
    return pool?.published ? this.edition(pool.edition_id) : null;
  }

  async overview(tournamentId: number, community: CommunityService): Promise<CommunityOverview | null> {
    if (!await this.tournament(tournamentId)) return null;
    const [tournament] = await this.sources.tournaments([tournamentId]);
    // An edition that switched the module off takes no reviews, so it is not offered.
    const editionRows = (await this.sources.editionsOfTournament(tournamentId))
      .filter((row) => row.status !== 'draft' && communityOn(row.settings, tournament?.settings))
      .map(({ id, name, status }) => ({ id, name, status }));
    const published = await this.sources.publishedPools(editionRows.map((row) => row.id));
    const pools = editionRows.flatMap((edition) => published
      .filter((pool) => pool.edition_id === edition.id).sort((x, y) => x.id - y.id));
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
