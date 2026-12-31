"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { StatusChip } from "@/components/status-chip"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserRank,
} from "@/components/entity"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import {
  RosterCard,
  RosterCardActions,
  RosterCardActionButton,
  RosterCardGrid,
} from "@/components/roster-card"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { AnnounceResultsDialog } from "@/features/screening/announce-results-dialog"
import { ScreeningJobProgress } from "@/features/screening/screening-job-progress"
import { type Row } from "@/features/screening/screening-rows"
import { ScreeningDecisionDialog } from "@/features/screening/screening-decision-dialog"
import { type QueueTab } from "@/features/screening/screenings-model"
import type { ScreeningsPageModel } from "@/features/screening/use-screenings-page"

export function ScreeningsView({ model }: { model: ScreeningsPageModel }) {
  const {
    t,
    edition_id,
    guild_id,
    announceOpen,
    setAnnounceOpen,
    filters,
    paging,
    editionBase,
    tab,
    setTab,
    setSelectedPlayerId,
    notes,
    setNotes,
    reply,
    setReply,
    bulkBusy,
    bulkProgress,
    edition,
    appealsOpen,
    queue,
    page,
    counts,
    setSelectedItem,
    selected,
    openItem,
    decide,
    revert,
    review,
    confirmThen,
    bulkApprovePassing,
    visible,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:screenings.title")}
      description={t("dashboard:screenings.queueDescription")}
      actions={
        <Toolbar>
          <Button
            disabled={bulkBusy || counts.pending === 0}
            loading={bulkBusy}
            onClick={() => void bulkApprovePassing()}
          >
            {t("dashboard:screenings.bulkApprove")}
          </Button>
          <Button variant="outline" onClick={() => setAnnounceOpen(true)}>
            {t("dashboard:screenings.announceResults")}
          </Button>
        </Toolbar>
      }
    >
      <AnnounceResultsDialog
        editionId={edition_id}
        guildId={guild_id}
        open={announceOpen}
        onOpenChange={setAnnounceOpen}
      />
      <Stack spacing="loose">
        <EditionOpsNextBanner
          editionId={edition_id}
          edition={(edition.data ?? null) as Row | null}
          editionBase={editionBase}
          stepIds={["screen", "announce", "startTournament", "toAssignment"]}
        />
        {bulkProgress ? <ScreeningJobProgress value={bulkProgress} /> : null}

        <Toolbar>
          <Button size="sm" variant={tab === "pending" ? "default" : "outline"} onClick={() => setTab("pending")}>
            {t("dashboard:screenings.tabPending")} ({counts.pending})
          </Button>
          <Button size="sm" variant={tab === "reviewed" ? "default" : "outline"} onClick={() => setTab("reviewed")}>
            {t("dashboard:screenings.tabReviewed")} ({counts.reviewed})
          </Button>
          <Button size="sm" variant={tab === "appeals" ? "default" : "outline"} onClick={() => setTab("appeals")}>
            {t("dashboard:screenings.tabAppeals")} ({counts.appeals})
          </Button>
        </Toolbar>

        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:screenings.searchPlaceholder")}
          activeCount={filters.values.q ? 1 : 0}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={tab === "pending" ? "" : tab}
            onChange={(value) => setTab((value || "pending") as QueueTab)}
            options={[
              { value: "reviewed", label: t("dashboard:screenings.tabReviewed") },
              { value: "appeals", label: t("dashboard:screenings.tabAppeals") },
            ]}
          />
        </ListFilters>

        {queue.isLoading ? <LoadingState /> : null}
        {!queue.isLoading && visible.length === 0 ? (
          <EmptyState
            title={
              tab === "pending"
                ? t("dashboard:screenings.emptyPending")
                : tab === "appeals"
                  ? t("dashboard:screenings.noAppeals")
                  : t("dashboard:screenings.empty")
            }
          />
        ) : null}

        {page.meta.total > 0 ? (
          <ListCount shown={visible.length} total={page.meta.total} />
        ) : null}

        <RosterCardGrid compact>
          {visible.map((item) => {
            const country = rowUserCountry(item.player)
            const cover =
              (typeof item.player.coverUrl === "string" && item.player.coverUrl)
              || (typeof item.player.banner === "string" && item.player.banner)
              || null
            return (
              <RosterCard
                key={item.playerId}
                compact
                coverUrl={cover}
                avatarUrl={rowUserAvatar(item.player)}
                title={rowUserDisplayName(item.player)}
                subtitle={rowUserRank(item.player) ?? "—"}
                country={country}
                status={item.screening ? item.status : "pending"}
                statusKind="screening"
                meta={
                  item.check.ok ? (
                    <StatusChip status="approved" label={t("dashboard:screenings.verifyPass")} />
                  ) : (
                    <StatusChip status="failed" label={t("dashboard:screenings.verifyFail")} />
                  )
                }
                onClick={() => void openItem(item.playerId)}
                actions={
                  <RosterCardActions>
                    <RosterCardActionButton
                      variant="default"
                      onClick={() => void openItem(item.playerId)}
                    >
                      {t("dashboard:screenings.verify")}
                    </RosterCardActionButton>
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
          shown={visible.length}
          disabled={queue.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />

        <ScreeningDecisionDialog
          selected={selected}
          setSelectedPlayerId={setSelectedPlayerId}
          setSelectedItem={setSelectedItem}
          t={t}
          notes={notes}
          setNotes={setNotes}
          reply={reply}
          setReply={setReply}
          appealsOpen={appealsOpen}
          review={review}
          confirmThen={confirmThen}
          decide={decide}
          revert={revert}
        />
      </Stack>
    </EditionPageChrome>
  )
}
