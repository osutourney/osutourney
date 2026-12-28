/** Compile-time proof that what the API publishes is still what this app reads. */
import type { BeatmapView, LobbyView, MappoolView, MatchView, RoundView, TeamView } from "@osutourney/contracts"
import type { RemoteBeatmap, RemoteLobby, RemoteMappool, RemoteMatch, RemoteRound, RemoteTeam } from "./remote-api"

type Expect<Check extends true> = Check
type Reads<View, Read> = View extends Read ? true : false

export type ViewConformance = [
  Expect<Reads<RoundView, RemoteRound>>,
  Expect<Reads<LobbyView, RemoteLobby>>,
  Expect<Reads<MatchView, RemoteMatch>>,
  Expect<Reads<TeamView, RemoteTeam>>,
  Expect<Reads<MappoolView, RemoteMappool>>,
  Expect<Reads<BeatmapView, RemoteBeatmap>>,
]
