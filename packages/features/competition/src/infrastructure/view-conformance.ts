/**
 * Compile-time proof that the stored rows still satisfy the published views. It stops compiling
 * when a column a client depends on is renamed, removed or changes type.
 */
import type { LobbyView, MatchScoreView, MatchView, RoundView, TeamScoreView } from '@osutourney/contracts';
import type { lobbies, matches, matchScores, rounds, teamScores } from '@osutourney/database';

/** JSON columns are untyped in the schema, so only their presence is checked here. */
type Serialized<Value> = unknown extends Value ? any : Value extends Date ? string : Value;
type OnTheWire<Row> = { [Key in keyof Row]: Serialized<Row[Key]> };

type Conforms<Row, View> = keyof View extends keyof Row
  ? OnTheWire<Row> extends View
    ? true
    : ['type changed', OnTheWire<Row>]
  : ['missing columns', Exclude<keyof View, keyof Row>];

type Expect<Check extends true> = Check;

export type ViewConformance = [
  Expect<Conforms<typeof rounds.$inferSelect, RoundView>>,
  Expect<Conforms<typeof lobbies.$inferSelect, LobbyView>>,
  Expect<Conforms<typeof matches.$inferSelect, MatchView>>,
  Expect<Conforms<typeof teamScores.$inferSelect, TeamScoreView>>,
  Expect<Conforms<typeof matchScores.$inferSelect, MatchScoreView>>,
];
