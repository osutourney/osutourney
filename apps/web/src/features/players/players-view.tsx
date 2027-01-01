"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { IconCalendar, IconChartBar, IconScale, IconStar, IconTrophy, IconBolt } from "@tabler/icons-react"
import Link from "next/link"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserOsuId,
  rowUserRank,
} from "@/components/entity"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { RowMenu } from "@/components/list-row"
import {
  RosterCard,
  RosterCardActionButton,
  RosterCardActions,
  RosterCardChip,
  RosterCardGrid,
} from "@/components/roster-card"
import { AssignDivisionDialog } from "@/features/divisions/assign-division-dialog"
import { PlayerScreeningDialog } from "@/features/screening/player-screening-dialog"
import { PlayerTierDialog, RatingsImportDialog } from "@/features/screening/player-stats-dialogs"
import { NO_TIER } from "@/lib/list-filters"
import { formatDateTime } from "@/lib/format-date"
import { teamIdOf, divisionIdOf, formatNumber } from "@/features/players/players-model"
import { TransferDialog } from "@/features/players/transfer-dialog"
import type { PlayersPageModel } from "@/features/players/use-players-page"

export function PlayersView({ model }: { model: PlayersPageModel }) {
  const {
    t,
    router,
    lng,
    tournament_id,
    edition_id,
    playersBase,
    modules,
    filters,
    paging,
    assignFor,
    setAssignFor,
    transferFor,
    setTransferFor,
    screenFor,
    setScreenFor,
    tierFor,
    setTierFor,
    ratingsOpen,
    setRatingsOpen,
    refreshJob,
    canScreen,
    canManageStats,
    rosterRules,
    usesRating,
    query,
    refresh,
    refreshOutput,
    refreshStats,
    page,
    teamName,
    recordByTeam,
    divisionName,
    rows,
    checkIn,
    canCheckIn,
    menuFor,
    exportCsv,
    statusOptions,
    teamOptions,
    divisionOptions,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:players.title")}
      description={t("dashboard:players.description")}
      actions={
        <Toolbar>
          {canManageStats && page.meta.total > 0 ? (
            <Button variant="outline" loading={refreshJob !== null} onClick={() => void refreshStats()}>
              {refreshOutput?.total
                ? t("dashboard:playerStats.refreshing", { done: refreshOutput.done ?? 0, total: refreshOutput.total })
                : t("dashboard:playerStats.refresh")}
            </Button>
          ) : null}
          {canManageStats && rosterRules ? (
            <Button variant="outline" onClick={() => setRatingsOpen(true)}>
              {t("dashboard:playerStats.ratingsTitle")}
            </Button>
          ) : null}
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
            {t("dashboard:rowMenu.exportCsv")}
          </Button>
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:players.filterPlaceholder")}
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
            label={t("dashboard:rows.team")}
            value={filters.values.team}
            onChange={(team) => filters.set({ team })}
            options={teamOptions}
          />
          {rosterRules?.tiers.length ? (
            <FilterSelect
              label={t("dashboard:playerStats.tier")}
              value={filters.values.tier}
              onChange={(tier) => filters.set({ tier })}
              options={[
                ...rosterRules.tiers.map(({ name }) => ({ value: name, label: name })),
                { value: NO_TIER, label: t("dashboard:playerStats.noTier") },
              ]}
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
        {!query.isLoading && !query.isError && page.meta.total === 0 && filters.activeCount === 0 && !filters.values.q ? (
          <EmptyState
            title={t("dashboard:players.empty")}
            description={t("dashboard:players.emptyHint")}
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
            const team = teamIdOf(row)
            const record = team ? recordByTeam.get(team) : undefined
            const division = divisionIdOf(row)
            const country = rowUserCountry(row)
            const joined = row.joinedAt ?? row.createdAt
            return (
              <RosterCard
                key={String(row.id)}
                coverUrl={"coverUrl" in row ? row.coverUrl : null}
                avatarUrl={rowUserAvatar(row)}
                title={rowUserDisplayName(row)}
                subtitle={
                  team
                    ? String(row.team_name ?? teamName.get(team) ?? team)
                    : t("dashboard:rows.freeAgent")
                }
                country={country}
                status={String(row.status ?? "registered")}
                statusKind="player"
                onClick={() => router.push(`${playersBase}/${String(row.id)}`)}
                stats={[
                  { label: "PP", icon: <IconBolt aria-hidden />, accent: "rose" as const, value: formatNumber(row.pp, lng) },
                  { label: t("dashboard:rows.rank"), icon: <IconChartBar aria-hidden />, accent: "sky" as const, value: rowUserRank(row) ?? "—" },
                  ...(rosterRules?.bws ? [{ label: "BWS", icon: <IconScale aria-hidden />, accent: "violet" as const, value: formatNumber(row.bws, lng) }] : []),
                  ...(usesRating
                    ? [{ label: t("dashboard:playerStats.rating"), icon: <IconStar aria-hidden />, accent: "amber" as const, value: formatNumber(row.rating, lng) }]
                    : []),
                  {
                    label: t("dashboard:rows.teamRecord"), icon: <IconTrophy aria-hidden />, accent: "amber" as const,
                    value: record ? `${record.wins}-${record.losses}` : "—",
                  },
                  {
                    label: t("dashboard:players.joinedAt"), icon: <IconCalendar aria-hidden />, accent: "teal" as const, wide: true,
                    value: joined ? formatDateTime(String(joined)) : "—",
                  },
                ]}
                meta={
                  <>
                    {rosterRules?.tiers.length ? (
                      <RosterCardChip>
                        {row.tier ? String(row.tier) : t("dashboard:playerStats.noTier")}
                      </RosterCardChip>
                    ) : null}
                    {modules.multiDivision ? (
                      <RosterCardChip>
                        {division
                          ? (divisionName.get(division) ?? division)
                          : t("dashboard:rows.unassigned")}
                      </RosterCardChip>
                    ) : null}
                    {rowUserOsuId(row) ? <RosterCardChip>osu! {rowUserOsuId(row)}</RosterCardChip> : null}
                  </>
                }
                actions={
                  <RosterCardActions>
                    {canScreen ? (
                      <RosterCardActionButton
                        variant="default"
                        onClick={() => setScreenFor(row)}
                      >
                        {t("dashboard:rowMenu.screen")}
                      </RosterCardActionButton>
                    ) : null}
                    {!canScreen && canCheckIn(row) ? (
                      <RosterCardActionButton
                        variant="default"
                        onClick={() => void checkIn(row)}
                      >
                        {t("dashboard:rowMenu.checkIn")}
                      </RosterCardActionButton>
                    ) : null}
                    {!canScreen && !canCheckIn(row) ? (
                      <RosterCardActionButton
                        variant="outline"
                        render={<Link href={`${playersBase}/${String(row.id)}`} />}
                      >
                        {t("dashboard:players.openDetails")}
                      </RosterCardActionButton>
                    ) : null}
                    <RowMenu actions={menuFor(row)} />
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

      <AssignDivisionDialog
        editionId={edition_id}
        type="player"
        entry={
          assignFor
            ? { id: String(assignFor.id), name: rowUserDisplayName(assignFor), divisionId: divisionIdOf(assignFor) }
            : null
        }
        open={assignFor !== null}
        onOpenChange={(open) => !open && setAssignFor(null)}
        onAssigned={refresh}
      />

      <PlayerScreeningDialog
        editionId={edition_id}
        player={screenFor}
        playerName={screenFor ? rowUserDisplayName(screenFor) : ""}
        screeningsHref={`/${lng}/dashboard/${tournament_id}/${edition_id}/screenings`}
        open={screenFor !== null}
        onOpenChange={(open) => !open && setScreenFor(null)}
        onDone={refresh}
      />

      <RatingsImportDialog editionId={edition_id} open={ratingsOpen} onOpenChange={setRatingsOpen} onDone={refresh} />
      <PlayerTierDialog
        player={tierFor}
        playerName={tierFor ? rowUserDisplayName(tierFor) : ""}
        rules={rosterRules}
        onOpenChange={(open) => !open && setTierFor(null)}
        onDone={refresh}
      />

      <TransferDialog
        player={transferFor}
        onClose={() => setTransferFor(null)}
        onDone={refresh}
      />
    </EditionPageChrome>
  )
}
