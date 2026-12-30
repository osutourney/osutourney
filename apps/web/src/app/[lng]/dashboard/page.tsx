"use client"

import { GAMEMODE_OPTIONS } from "@/features/dashboard/create-edition-dialog"
import type { TournamentSummaryView } from '@osutourney/contracts/read-views';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Segmented,
  LoadingState,
  PageHeader,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { TournamentSummaryCard } from "@/features/dashboard/tournament-summary-card"
import { useUrlFilters } from "@/lib/use-url-filters"
import type { TournamentCard } from "@/features/site/api"
import { createEdition, createTournament, listManagedTournaments } from "@/lib/dashboard-api"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { LinkDiscordPrompt } from "@/features/auth/link-discord-prompt"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { publicTournamentId } from "@/lib/public-id"

function shortFromName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 16) || "tourney"
}

export default function DashboardPage() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const router = useRouter()
  const { user } = useAuth()
  const needsDiscord = Boolean(user && !user.discordId)
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [gamemode, setGamemode] = useState("osu")
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const q = filters.values.q
  const query = useQuery({
    queryKey: ["dash-tournaments", paging.page, paging.limit, q],
    queryFn: () => listManagedTournaments(withPageParams({ q }, paging.page, paging.limit)),
  })
  const create = useMutation({
    mutationFn: async () => {
      const created = await createTournament({
        name: name.trim(),
        shortName: shortFromName(name),
        rules: {},
        settings: {},
        active: true,
      })
      const tournamentId = Number(created.id)
      // The first edition is a draft; if it fails the tournament still exists and its console opens.
      return createEdition({
        tournament_id: tournamentId,
        name: t("dashboard:tournaments.firstEditionName"),
        gamemode,
      }).then(
        ({ edition }) => ({ path: `${tournamentId}/${edition.id}`, error: null }),
        (error: unknown) => ({ path: String(tournamentId), error }),
      )
    },
    onSuccess: ({ path, error }) => {
      if (error) notify.error(error)
      else notify.success(t("dashboard:tournaments.tournamentCreated"))
      setName("")
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ["dash-tournaments"] })
      router.push(`/${lng}/dashboard/${path}`)
    },
    onError: (e) => notify.error(e),
  })
  const page = useMemo(() => asPagedList<TournamentSummaryView>(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const rows = allRows

  return (
    <div className="dash-page">
      <PageHeader
        title={t("dashboard:tournaments.title")}
        description={t("dashboard:tournaments.pageDescription")}
        actions={
          <Button onClick={() => setOpen(true)}>{t("dashboard:tournaments.create")}</Button>
        }
      />

      {needsDiscord ? <LinkDiscordPrompt description={t("auth.linkDiscordOrganizeHint")} /> : null}

      <ListFilters
        search={q}
        onSearchChange={(next) => filters.set({ q: next })}
        searchPlaceholder={t("dashboard:tournaments.searchPlaceholder")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />

      {query.isLoading ? <LoadingState /> : null}
      {query.error ? (
        <EmptyState title={t("dashboard:list.loadFailed")}>
          <Button variant="outline" onClick={() => query.refetch()}>
            {t("dashboard:list.retry")}
          </Button>
        </EmptyState>
      ) : null}
      {!query.isLoading && !query.error && allRows.length === 0 ? (
        <EmptyState
          title={t("dashboard:tournaments.empty")}
          description={t("dashboard:tournaments.emptyDescription")}
        >
          <Button onClick={() => setOpen(true)}>{t("dashboard:tournaments.create")}</Button>
        </EmptyState>
      ) : null}
      {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
      {!query.isLoading && page.meta.total === 0 && q ? (
        <EmptyState title={t("dashboard:list.emptyFiltered")} />
      ) : null}
      <div className="page-grid page-grid--cards">
        {rows.map((row) => {
          const tournamentId = publicTournamentId(row)
          return (
            <TournamentSummaryCard.Compact
              key={tournamentId}
              card={row as TournamentCard}
              href={`/${lng}/dashboard/${tournamentId}`}
            />
          )
        })}
      </div>
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={rows.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:tournaments.create")}</DialogTitle>
            <DialogDescription>{t("dashboard:tournaments.pageDescription")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:tournaments.namePlaceholder")}
              description={t("dashboard:tournament.nameHint")}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("dashboard:tournaments.namePlaceholder")}
                autoFocus
              />
            </FormField>
            <FormField label={t("dashboard:tournament.editionGamemode")}>
              <Segmented
                aria-label={t("dashboard:tournament.editionGamemode")}
                value={gamemode}
                onValueChange={setGamemode}
                options={GAMEMODE_OPTIONS}
              />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={!name.trim()}
                loading={create.isPending}
                onClick={() => create.mutate()}
              >
                {t("dashboard:common.create")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </div>
  )
}
