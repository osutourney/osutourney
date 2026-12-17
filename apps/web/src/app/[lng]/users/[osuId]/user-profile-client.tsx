"use client"

import { Button, EmptyState, LoadingState, PageHeader, Stack, Text, Toolbar } from "@osutourney/ui"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { EntityThumb } from "@/components/entity-thumb"
import { searchCatalog } from "@/features/catalogs/catalogs"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { labelOf } from "@/components/resource-list"

export function UserProfileClient({ lng, osuId }: { lng: string; osuId: string }) {
  const { t } = useSiteI18n(lng)
  const osuProfile = `https://osu.ppy.sh/users/${encodeURIComponent(osuId)}`

  const users = useQuery({
    queryKey: ["user-profile", osuId],
    queryFn: () => searchCatalog("users", osuId, 8),
  })

  const match =
    (users.data ?? []).find(
      (row) => String(row.osu_id ?? row.osuId ?? "") === osuId,
    ) ?? (users.data ?? [])[0]

  const displayName = match
    ? String(match.username ?? labelOf(match as Record<string, unknown>, t("userProfile.player")))
    : osuId
  const avatarUrl = match
    ? String(match.avatarUrl ?? match.avatar_url ?? "")
    : ""

  return (
    <Stack spacing="loose" className="site-user-profile">
      <PageHeader
        title={t("userProfile.title")}
        description={t("userProfile.description")}
        actions={
          <Toolbar>
            <Button
              size="sm"
              render={<a href={osuProfile} target="_blank" rel="noreferrer" />}
            >
              {t("userProfile.openOsu")}
            </Button>
            <Button size="sm" variant="outline" render={<Link href={`/${lng}/tournaments`} />}>
              {t("nav.tournaments")}
            </Button>
          </Toolbar>
        }
      />
      <div className="site-user-profile__hero">
        <div className="site-user-profile__hero-identity">
          <EntityThumb src={avatarUrl || null} name={displayName} kind="avatar" />
          <div className="site-user-profile__hero-text">
            <Text style={{ fontWeight: 800, fontSize: "1.35rem" }}>{displayName}</Text>
            <Text muted>
              {t("settings.osuId")}: {osuId}
            </Text>
          </div>
        </div>
      </div>
      {users.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {!users.isLoading && !match ? (
        <EmptyState title={t("userProfile.notFound")} description={t("userProfile.notFoundHint")} />
      ) : null}
      {match ? (
        <Stack spacing="tight" className="site-user-profile__meta">
          {match.discord_id || match.discordId ? (
            <Text muted>
              Discord: {String(match.discord_id ?? match.discordId)}
            </Text>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
