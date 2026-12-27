"use client"

import { Button, EmptyState, LoadingState, PageHeader, Stack, Text } from "@osutourney/ui"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { searchDiscordGuilds, getBotInvite } from "@/features/discord/api"
import { useAuth } from "@/features/auth/auth-provider"
import { LinkDiscordPrompt } from "@/features/auth/link-discord-prompt"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { GuildSummaryCard } from "@/components/guild-summary-card"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"

type GuildRow = Record<string, unknown>

function botInGuild(g: GuildRow) {
  return g.bot_in_guild === true || g.botInGuild === true
}

function guildIcon(g: GuildRow) {
  const url = g.icon_url ?? g.iconUrl ?? g.icon
  return typeof url === "string" && url ? url : null
}

export default function DashboardIndexPage() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const { user } = useAuth()
  const needsDiscord = Boolean(user && !user.discordId)
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const q = filters.values.q

  const guildsQuery = useQuery({
    queryKey: ["discord-guilds-directory", paging.page, paging.limit, q],
    queryFn: () =>
      searchDiscordGuilds({}, withPageParams({ q }, paging.page, paging.limit)),
  })

  const page = useMemo(() => asPagedList<GuildRow>(guildsQuery.data, paging.limit), [guildsQuery.data, paging.limit])
  const directoryGuilds = page.items
  const gridGuilds = directoryGuilds

  async function invite(id: string) {
    try {
      const res = (await getBotInvite(
        id,
        `${window.location.origin}/${lng}/dashboard/${id}`,
      )) as { url?: string }
      if (res?.url) window.open(res.url, "_blank", "noopener,noreferrer")
      else notify.error(t("dashboard:index.inviteBot"))
    } catch (e) {
      notify.error(e)
    }
  }

  return (
    <Stack spacing="loose" className="site-content__comp site-content__site-content-max">
      <PageHeader
        title={t("dashboard:index.title")}
        description={t("dashboard:index.description")}
      />

      {needsDiscord ? <LinkDiscordPrompt description={t("auth.linkDiscordOrganizeHint")} /> : null}

      <Stack spacing="tight">
        <Text style={{ fontWeight: 600 }}>{t("dashboard:index.yourGuilds")}</Text>
        <Text muted>{t("dashboard:index.yourGuildsHint")}</Text>
      </Stack>

      <ListFilters
        search={q}
        onSearchChange={(next) => filters.set({ q: next })}
        searchPlaceholder={t("dashboard:index.searchPlaceholder")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />

      {guildsQuery.isLoading ? <LoadingState /> : null}
      {page.meta.total > 0 ? (
        <ListCount shown={gridGuilds.length} total={page.meta.total} />
      ) : null}
      {!needsDiscord && !guildsQuery.isLoading && gridGuilds.length === 0 ? (
        <EmptyState
          title={t("dashboard:index.noResults")}
          description={t("dashboard:index.noResultsHint")}
        >
          {q ? (
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      <div className="page-grid page-grid--cards">
        {gridGuilds.map((g) => {
          const id = String(g.id ?? "")
          const name = String(g.name ?? id)
          const ready = botInGuild(g)
          return (
            <GuildSummaryCard
              key={id}
              name={name}
              iconUrl={guildIcon(g)}
              botReady={ready}
              href={`/${lng}/dashboard/${id}`}
              onInvite={() => void invite(id)}
              openLabel={t("dashboard:index.openServer")}
              inviteLabel={t("dashboard:index.inviteBot")}
            />
          )
        })}
      </div>
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={gridGuilds.length}
        disabled={guildsQuery.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
