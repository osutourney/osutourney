/** Compile-time proof that what the API publishes is still what this app reads. */
import type { LobbyView, MatchView, RoundView } from "@osutourney/contracts"
import type { RemoteLobby, RemoteMatch, RemoteRound } from "./remote-api"

type Expect<Check extends true> = Check
type Reads<View, Read> = View extends Read ? true : false

export type ViewConformance = [
  Expect<Reads<RoundView, RemoteRound>>,
  Expect<Reads<LobbyView, RemoteLobby>>,
  Expect<Reads<MatchView, RemoteMatch>>,
]
