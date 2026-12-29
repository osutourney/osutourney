import { isRoundActive, isRoundStatsPublic } from '@osutourney/contracts/competition';
import { matches, rounds, type Database } from '@osutourney/database';
import { and, desc, eq, or, sql } from 'drizzle-orm';

import { countHeadToHeadWins, asRecord } from './stats-shared.js';
import { RoundVisibility } from './infrastructure/round-visibility.js';
import { EditionStats } from './edition-stats.js';
import { SiteStats } from './site-stats.js';
export { SiteStatsVisibilityError, countHeadToHeadWins, collectDraftSources } from './stats-shared.js';
export type { SiteRoundStatsMeta, HeadToHeadMatch, QualifierSeedRow, QualifierSeedsResponse } from './stats-shared.js';

export * from './summaries.js';
export * from './score-stats.js';
export * from './draft-stats.js';
export * from './mvp.js';

export {
  exportEditionPlayers,
  exportEditionStats,
  exportEditionTeams,
} from './export-edition.js';
export { exportEditionSeeds, seedsToCsv } from './export-seeds.js';
export class StatsService {
  private readonly visibility: RoundVisibility;
  private readonly edition: EditionStats;
  private readonly site: SiteStats;

  constructor(private readonly db: Database) {
    this.visibility = new RoundVisibility(this.db);
    this.edition = new EditionStats(this.db, this.visibility);
    this.site = new SiteStats(this.db, this.visibility, this.edition);
  }
  editionOverview: EditionStats['editionOverview'] = (...args) => this.edition.editionOverview(...args);

  /** Record between two teams on the public site: rounds that are on and with public stats. */
  async siteH2h(teamA: number, teamB: number) {
    const rows = await this.db.select({
      id: matches.id,
      home_team_id: matches.home_team_id,
      away_team_id: matches.away_team_id,
      winner_team_id: matches.winner_team_id,
      settings: rounds.settings,
    }).from(matches).innerJoin(rounds, eq(rounds.id, matches.round_id)).where(or(
      and(eq(matches.home_team_id, teamA), eq(matches.away_team_id, teamB)),
      and(eq(matches.home_team_id, teamB), eq(matches.away_team_id, teamA)),
    )).orderBy(
      sql`${matches.endedAt} desc nulls last`,
      sql`${matches.scheduledAt} desc nulls last`,
      desc(matches.createdAt),
    );
    const visible = rows.filter((row) => isRoundActive(row.settings)
      && isRoundStatsPublic(asRecord(row.settings).statsVisibility));
    return countHeadToHeadWins(visible, teamA, teamB);
  }
  editionLeaderboard: EditionStats['editionLeaderboard'] = (...args) => this.edition.editionLeaderboard(...args);
  playerRegistrationCounts: EditionStats['playerRegistrationCounts'] = (...args) => this.edition.playerRegistrationCounts(...args);
  /**
   * Staff-facing qualifier leaderboard: the seeds computed for the whole round
   * (`rounds.settings.qualifier`), one row per team.
   */
  editionQualifierSeeds: EditionStats['editionQualifierSeeds'] = (...args) => this.edition.editionQualifierSeeds(...args);
  /** Without `includeHidden`: published pools only, and picks of rounds with public stats. */
  mappoolPickCounts: EditionStats['mappoolPickCounts'] = (...args) => this.edition.mappoolPickCounts(...args);
  editionMappoolPickCounts: EditionStats['editionMappoolPickCounts'] = (...args) => this.edition.editionMappoolPickCounts(...args);
  /** Win-loss record and current round for every team with a match in the edition. */
  teamRecords: EditionStats['teamRecords'] = (...args) => this.edition.teamRecords(...args);
  /** Team and player score aggregates per mappool slot, for the Statistics views. */
  scoreStats: EditionStats['scoreStats'] = (...args) => this.edition.scoreStats(...args);
  /**
   * Pick / ban / protect rates per slot and round from persisted drafts: sync matches keep theirs in
   * `matches.result.draft`, async series in `bracket_nodes.state.series_draft.draft` (one per node).
   * Forfeited matches are skipped.
   */
  draftStats: EditionStats['draftStats'] = (...args) => this.edition.draftStats(...args);
  /** Star average/range per mappool and per round (one pool can be reused across rounds). */
  mappoolStarSummaries: EditionStats['mappoolStarSummaries'] = (...args) => this.edition.mappoolStarSummaries(...args);
  /** Rounds for the public stats picker; the ones turned off are only for `manageAll`. */
  siteRoundStatsMeta: RoundVisibility['siteRoundStatsMeta'] = (...args) => this.visibility.siteRoundStatsMeta(...args);
  /**
   * Resolve which rounds may contribute to site stats for this viewer.
   * When `roundId` is set and not visible → throws SiteStatsVisibilityError.
   */
  resolveSiteVisibleRoundIds: RoundVisibility['resolveSiteVisibleRoundIds'] = (...args) => this.visibility.resolveSiteVisibleRoundIds(...args);
  siteEditionOverview: SiteStats['siteEditionOverview'] = (...args) => this.site.siteEditionOverview(...args);
  siteEditionLeaderboard: SiteStats['siteEditionLeaderboard'] = (...args) => this.site.siteEditionLeaderboard(...args);
  siteEditionMappoolPickCounts: SiteStats['siteEditionMappoolPickCounts'] = (...args) => this.site.siteEditionMappoolPickCounts(...args);
  siteScoreStats: SiteStats['siteScoreStats'] = (...args) => this.site.siteScoreStats(...args);
  /**
   * Per-round MVP (top 3) from playerScores for rounds visible to the viewer.
   * Optional `roundId` narrows to one round (404/private if not visible).
   */
  siteEditionMvp: SiteStats['siteEditionMvp'] = (...args) => this.site.siteEditionMvp(...args);
}
