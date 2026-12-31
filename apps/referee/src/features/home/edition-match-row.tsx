import { editionMatchIndex, readMatchMeta } from "@osutourney/contracts/match-meta"
import { lobbyStaffIds } from "@osutourney/rules/node-draft"
import { formatBestOfForRound, resolveBestOf } from "@osutourney/rules/referee-rules-facts"
import { t as i18nT, type Locale } from "@osutourney/i18n"
import { statusClass, statusText } from "../../lib/status-text"
import { Badge, Button } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"
import type {
  AuthUser,
  RemoteLobby,
  RemoteMatch,
  RemotePlayer,
  RemoteRound,
  RemoteTeam,
  StaffEdition,
} from "../../lib/remote-api"
import { idOf, scoreOf, sideMark } from "./edition-match-helpers"
import { RefMatchCard } from "./ref-match-card"

type EditionMatchRowProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  user: AuthUser
  match: RemoteMatch
  editionId: string
  edition: StaffEdition
  editionSettings: StaffEdition["settings"]
  teamsById: Map<string, RemoteTeam>
  playersByTeam: Map<string, RemotePlayer[]>
  roundsById: Map<string, RemoteRound>
  lobbyById: Map<string, RemoteLobby>
  claimPending: boolean
  onClaim: (input: { lobbyId: string; leave: boolean }) => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
}

export function EditionMatchRow({
  t,
  locale,
  user,
  match,
  editionId,
  edition,
  editionSettings,
  teamsById,
  playersByTeam,
  roundsById,
  lobbyById,
  claimPending,
  onClaim,
  onOpenMatch,
}: EditionMatchRowProps) {
  const formatTime = (iso: string | null) => {
    if (!iso) return "—"
    const d = new Date(iso)
    return Number.isNaN(d.getTime())
      ? "—"
      : new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(d)
  }

  const home = idOf(match, "home_team_id", "homeTeamId")
  const away = idOf(match, "away_team_id", "awayTeamId")
  const homeSide = sideMark(home, teamsById, playersByTeam)
  const awaySide = sideMark(away, teamsById, playersByTeam)
  if ((match as Record<string, unknown>).home_team_name) {
    homeSide.name = String((match as Record<string, unknown>).home_team_name)
  }
  if ((match as Record<string, unknown>).away_team_name) {
    awaySide.name = String((match as Record<string, unknown>).away_team_name)
  }
  const roundId = idOf(match, "round_id", "roundId")
  const round = roundId ? roundsById.get(roundId) : undefined
  const bestOf = resolveBestOf({
    matchBestOf: match.bestOf,
    roundSettings: round?.settings,
    editionSettings,
  })
  const bestOfLabel =
    bestOf != null
      ? formatBestOfForRound(round?.settings, editionSettings)
      : null
  const meta = readMatchMeta(match.result)
  const lobbyId = idOf(match, "lobby_id", "lobbyId")
  const lobby = lobbyId ? lobbyById.get(lobbyId) : undefined
  const matchIndex = editionMatchIndex(
    null,
    match as Record<string, unknown>,
    lobby as Record<string, unknown> | undefined,
  )
  const mpId = lobby ? lobby.externalId : null
  const isRef = lobby
    ? lobbyStaffIds(lobby as Record<string, unknown>, "referee").includes(
        String(user.id),
      )
    : false
  const targetLobby: RemoteLobby | null =
    lobby ??
    (lobbyId
      ? {
          id: lobbyId,
          name: `${homeSide.name} vs ${awaySide.name}`,
          edition_id: editionId,
          round_id: roundId,
          status: match.status,
        }
      : null)

  return (
    <RefMatchCard
      homeLabel={homeSide.name}
      awayLabel={awaySide.name}
      homeLogo={homeSide.logo}
      awayLogo={awaySide.logo}
      homeCountry={homeSide.country}
      awayCountry={awaySide.country}
      homeMuted={homeSide.muted}
      awayMuted={awaySide.muted}
      homeSideLabel={i18nT(locale, "edition.sideRed")}
      awaySideLabel={i18nT(locale, "edition.sideBlue")}
      scoreLabel={scoreOf(match)}
      roundLabel={round ? round.name : roundId ? roundId : "—"}
      whenLabel={formatTime(idOf(match, "scheduledAt", "scheduled_at"))}
      bestOfLabel={bestOfLabel}
      eventLabel={meta.eventLabel}
      indexBadge={
        matchIndex != null ? (
          <Badge variant="secondary" className="ref-match-card__index">
            {t("matchIndexBadge").replace("{n}", String(matchIndex))}
          </Badge>
        ) : null
      }
      mpBadge={
        mpId ? <Badge variant="default">#mp_{String(mpId)}</Badge> : null
      }
      status={
        match.status ? (
          <Badge variant="outline" className={statusClass("match", String(match.status))}>{statusText(locale, "match", String(match.status))}</Badge>
        ) : null
      }
      actions={
        <>
          {lobby ? (
            <Button
              size="sm"
              variant={isRef ? "outline" : "secondary"}
              loading={claimPending}
              onClick={() =>
                onClaim({ lobbyId: String(lobby.id), leave: isRef })
              }
            >
              {isRef ? t("leaveReferee") : t("claimReferee")}
            </Button>
          ) : null}
          {targetLobby ? (
            <Button
              size="sm"
              onClick={() => onOpenMatch(targetLobby, edition)}
            >
              {t("openMatch")}
            </Button>
          ) : null}
        </>
      }
    />
  )
}
