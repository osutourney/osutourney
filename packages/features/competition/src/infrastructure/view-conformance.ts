/**
 * Compile-time proof that the stored rows still satisfy the published views. It stops compiling
 * when a column a client depends on is renamed, removed or changes type.
 */
import type { Conforms, Expect, LobbyView, MatchScoreView, MatchView, RoundView, TeamScoreView } from '@osutourney/contracts';
import type { lobbies, matches, matchScores, rounds, teamScores } from '@osutourney/database';

export type ViewConformance = [
  Expect<Conforms<typeof rounds.$inferSelect, RoundView>>,
  Expect<Conforms<typeof lobbies.$inferSelect, LobbyView>>,
  Expect<Conforms<typeof matches.$inferSelect, MatchView>>,
  Expect<Conforms<typeof teamScores.$inferSelect, TeamScoreView>>,
  Expect<Conforms<typeof matchScores.$inferSelect, MatchScoreView>>,
];
