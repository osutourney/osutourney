"use client"

import { Button, EmptyState, LoadingState, PageHeader, Stack, Text, Toolbar } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { EntityThumb } from "@/components/entity-thumb"
import { FollowButton } from "@/features/community/follow-button"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getPlayerProfile } from "@/features/ratings/api"
import "@/features/ratings/ratings.css"

export function UserProfileClient({ lng, osuId }: { lng: string; osuId: string }) {
  const { t } = useSiteI18n(lng)
  const query = useQuery({ queryKey: ["player-profile", osuId], queryFn: () => getPlayerProfile(osuId), retry: false })
  const profile = query.data
  const day = (value: string | null) => (value ? new Date(value).toLocaleDateString(lng) : "")

  return (
    <Stack spacing="loose" className="ratings-page">
      <PageHeader
        title={profile?.player.username ?? t("userProfile.title")}
        description={t("userProfile.description")}
        actions={
          <Toolbar>
            {profile ? <FollowButton type="player" id={profile.player.userId} /> : null}
            <Button size="sm" variant="outline" render={<Link href={`/${lng}/leaderboard`} />}>
              {t("userProfile.leaderboard")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              render={<a href={`https://osu.ppy.sh/users/${encodeURIComponent(osuId)}`} target="_blank" rel="noreferrer" />}
            >
              {t("userProfile.openOsu")}
            </Button>
          </Toolbar>
        }
      />
      {query.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {query.isError ? (
        <EmptyState title={t("userProfile.notFound")} description={t("userProfile.notFoundHint")} />
      ) : null}
      {profile ? (
        <>
          <EntityThumb src={profile.player.avatarUrl} name={profile.player.username} kind="avatar" />
          <div className="ratings-cards">
            {([["year", "userProfile.thisYear"], ["all", "userProfile.allTime"]] as const).map(([period, label]) => {
              const standing = profile.ratings[period]
              return (
                <div key={period} className="ratings-card">
                  <Text muted>{t(label)}</Text>
                  <strong>{standing?.rating ?? "—"}</strong>
                  {standing ? (
                    <Text muted>
                      #{standing.rank} · {t("userProfile.record", { wins: standing.wins, matches: standing.matches })}
                    </Text>
                  ) : null}
                </div>
              )
            })}
            <div className="ratings-card">
              <Text muted>{t("userProfile.editions")}</Text>
              <strong>{profile.stats.editions}</strong>
            </div>
            <div className="ratings-card">
              <Text muted>{t("userProfile.maps")}</Text>
              <strong>{profile.stats.maps}</strong>
              <Text muted>
                {t("userProfile.averageScore", { score: profile.stats.averageScore.toLocaleString(lng) })}
                {profile.stats.averageAccuracy == null ? "" : ` · ${profile.stats.averageAccuracy}%`}
              </Text>
            </div>
          </div>
          {profile.recent.length ? <h2>{t("userProfile.recent")}</h2> : null}
          {profile.recent.map((match) => (
            <div key={match.matchId} className="ratings-row">
              <Link
                className="ratings-row__name"
                href={`/${lng}/tournaments/${match.tournamentId}/editions/${match.editionId}/matches/${match.matchId}`}
              >
                {match.matchup} · {match.tournamentName}
              </Link>
              <Text muted>{day(match.playedAt)}</Text>
              <strong>{match.delta > 0 ? `+${match.delta}` : match.delta}</strong>
              <Text muted>{match.rating}</Text>
            </div>
          ))}
          {profile.editions.length ? <h2>{t("userProfile.editions")}</h2> : null}
          {profile.editions.map((entry) => (
            <div key={entry.editionId} className="ratings-row">
              <Link className="ratings-row__name" href={`/${lng}/tournaments/${entry.tournamentId}/editions/${entry.editionId}`}>
                {entry.tournamentName} · {entry.editionName}
              </Link>
              <Text muted>{entry.teamName ?? ""}</Text>
            </div>
          ))}
        </>
      ) : null}
    </Stack>
  )
}
