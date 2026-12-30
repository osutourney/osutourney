/**
 * Compile-time proof that the stored rows still satisfy the published views. It stops compiling
 * when a column a client depends on is renamed, removed or changes type.
 */
import type {
  BracketNodeView,
  BracketView,
  LobbyView,
  MatchScoreView,
  MatchView,
  PlayerScoreView,
  RefereeReleaseView,
  RoundView,
  TeamScoreView,
} from '@osutourney/contracts/competition-views';
import type { Conforms, Expect } from '@osutourney/contracts/view-conforms';
import type {
  bracketNodes,
  brackets,
  lobbies,
  matches,
  matchScores,
  playerScores,
  refereeReleases,
  rounds,
  teamScores,
} from '@osutourney/database/competition';

export type ViewConformance = [
  Expect<Conforms<typeof rounds.$inferSelect, RoundView>>,
  Expect<Conforms<typeof lobbies.$inferSelect, LobbyView>>,
  Expect<Conforms<typeof matches.$inferSelect, MatchView>>,
  Expect<Conforms<typeof teamScores.$inferSelect, TeamScoreView>>,
  Expect<Conforms<typeof matchScores.$inferSelect, MatchScoreView>>,
  Expect<Conforms<typeof brackets.$inferSelect, BracketView>>,
  Expect<Conforms<typeof bracketNodes.$inferSelect, BracketNodeView>>,
  Expect<Conforms<typeof playerScores.$inferSelect, PlayerScoreView>>,
  Expect<Conforms<typeof refereeReleases.$inferSelect, RefereeReleaseView>>,
];
