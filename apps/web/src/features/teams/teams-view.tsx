"use client"

import { IconUserPlus, IconCalendar, IconChartBar, IconSwords, IconTrophy, IconUsers, IconBolt } from "@tabler/icons-react"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  IconButton,
  Avatar,
  AvatarImage,
  AvatarFallback,
} from "@osutourney/ui"
import { editionTeamFormation } from "@osutourney/rules/edition-registration"
import Link from "next/link"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { rowTeamIcon, rowUserDisplayName, rowUserRank } from "@/components/entity"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { labelOf } from "@/components/resource-list"
import {
  RosterCard,
  RosterCardActionButton,
  RosterCardActions,
  RosterCardChip,
  RosterCardGrid,
} from "@/components/roster-card"
import { formatDateTime } from "@/lib/format-date"
import { divisionIdOf } from "@/features/teams/teams-model"
import { AssignOrMovePlayerDialog } from "@/features/teams/assign-or-move-player-dialog"
import type { TeamsPageModel } from "@/features/teams/use-teams-page"

type TeamMember = { id: number; username: string | null; avatarUrl: string | null; pp: number | null }

export function TeamsView({ model }: { model: TeamsPageModel }) {
  const {
    t,
    edition_id,
    teamBase,
    router,
    qc,
    modules,
    filters,
    paging,
    assignFor,
    setAssignFor,
    query,
    edition,
    page,
    recordByTeam,
    divisionName,
    rows,
    statusOptions,
    divisionOptions,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:teams.title")}
      description={t("dashboard:teams.descriptionAssignOnly")}
      actions={edition.data && editionTeamFormation(edition.data) === "staff" ? (
        <Button variant="outline" render={<Link href={`${teamBase}/draft`} />}>
          {t("dashboard:teamDraft.title")}
        </Button>
      ) : undefined}
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          {modules.multiDivision ? (
            <FilterSelect
              label={t("dashboard:rows.division")}
              value={filters.values.division}
              onChange={(division) => filters.set({ division })}
              options={divisionOptions}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={statusOptions}
          />
        </ListFilters>

        {query.isLoading ? <LoadingState /> : null}
        {query.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => query.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!query.isLoading && !query.isError && page.meta.total === 0 && !filters.values.q && filters.activeCount === 0 ? (
          <EmptyState
            title={t("dashboard:teams.empty")}
            description={t("dashboard:teams.emptyHintAssignOnly")}
          />
        ) : null}
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
        {!query.isLoading && page.meta.total === 0 && (filters.activeCount > 0 || filters.values.q) ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : null}

        <RosterCardGrid>
          {rows.map((row) => {
            const record = recordByTeam.get(String(row.id))
            const seed = row.seed
            const averageRank = row.averageRank ?? rowUserRank(row)
            const division = divisionIdOf(row)
            const countries = Array.isArray(row.countries) ? row.countries : []
            const primaryCountry = typeof countries[0] === "string" ? countries[0] : null
            const created = row.createdAt
            const members = ((row as { members?: unknown }).members ?? []) as TeamMember[]
            const pps = members.flatMap((member) => (member.pp == null ? [] : [Number(member.pp)]))
            const averagePp = pps.length ? Math.round(pps.reduce((sum, pp) => sum + pp, 0) / pps.length) : null
            const settings =
              row.settings && typeof row.settings === "object" && !Array.isArray(row.settings)
                ? (row.settings as Record<string, unknown>)
                : {}
            const cover =
              (typeof settings.banner === "string" && settings.banner) ||
              (typeof row.logoUrl === "string" && row.logoUrl) ||
              rowTeamIcon(row)
            return (
              <RosterCard
                key={String(row.id)}
                coverUrl={typeof cover === "string" ? cover : null}
                avatarUrl={rowTeamIcon(row)}
                title={labelOf(row)}
                subtitle={
                  seed == null
                    ? t("dashboard:rows.noSeed")
                    : t("dashboard:rows.seed", { seed: String(seed) })
                }
                country={primaryCountry}
                status={String(row.status ?? "forming")}
                statusKind="team"
                stats={[
                  { label: t("dashboard:teams.members"), icon: <IconUsers aria-hidden />, accent: "violet" as const, value: members.length },
                  { label: t("dashboard:teams.averagePp"), icon: <IconBolt aria-hidden />, accent: "rose" as const, value: averagePp?.toLocaleString() ?? "—" },
                  {
                    label: t("dashboard:rows.averageRank"), icon: <IconChartBar aria-hidden />, accent: "sky" as const,
                    value: String(averageRank ?? "—"),
                  },
                  {
                    label: t("dashboard:rows.record"), icon: <IconTrophy aria-hidden />, accent: "amber" as const,
                    value: record ? `${record.wins}-${record.losses}` : "—",
                  },
                  {
                    label: t("dashboard:rows.currentRound"), icon: <IconSwords aria-hidden />, accent: "rose" as const,
                    value: record?.currentRound?.name ?? "—",
                  },
                  {
                    label: t("dashboard:teams.registeredAt"), icon: <IconCalendar aria-hidden />, accent: "teal" as const, wide: true,
                    value: created ? formatDateTime(String(created)) : "—",
                  },
                ]}
                meta={
                  <>
                    <RosterCardChip>
                      {t("dashboard:rows.captain")}: {rowUserDisplayName(row)}
                    </RosterCardChip>
                    {modules.multiDivision ? (
                      <RosterCardChip>
                        {division
                          ? (divisionName.get(division) ?? division)
                          : t("dashboard:rows.unassigned")}
                      </RosterCardChip>
                    ) : null}
                  </>
                }
                onClick={() => router.push(`${teamBase}/${row.id}`)}
                actions={
                  <RosterCardActions>
                    {members.length > 0 ? (
                      <span className="roster-card__members">
                        {members.slice(0, 6).map((member) => (
                          <Avatar key={member.id} size="sm">
                            {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt={member.username ?? ""} /> : null}
                            <AvatarFallback>{(member.username ?? "?").slice(0, 2).toUpperCase()}</AvatarFallback>
                          </Avatar>
                        ))}
                        {members.length > 6 ? <span>+{members.length - 6}</span> : null}
                      </span>
                    ) : null}
                    <RosterCardActionButton
                      variant="default"
                      render={<Link href={`${teamBase}/${row.id}`} />}
                    >
                      {t("dashboard:common.open")}
                    </RosterCardActionButton>
                    <IconButton
                      variant="ghost"
                      aria-label={t("dashboard:rowMenu.addPlayers")}
                      onClick={(event) => {
                        event.stopPropagation()
                        setAssignFor(row)
                      }}
                    >
                      <IconUserPlus aria-hidden />
                    </IconButton>
                  </RosterCardActions>
                }
              />
            )
          })}
        </RosterCardGrid>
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
      </Stack>

      <AssignOrMovePlayerDialog
        editionId={edition_id}
        team={assignFor}
        onClose={() => setAssignFor(null)}
        onDone={() => {
          void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
          void qc.invalidateQueries({ queryKey: ["players", edition_id] })
        }}
      />
    </EditionPageChrome>
  )
}
