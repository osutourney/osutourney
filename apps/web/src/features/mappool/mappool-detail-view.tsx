"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Segmented,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconAlertTriangle, IconStar } from "@tabler/icons-react"
import { Thread } from "@/features/community/thread"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { labelOf } from "@/components/resource-list"
import { MappoolFormDialog } from "@/features/mappool/mappool-form-dialog"
import { isPoolPublished } from "@/features/mappool/beatmap-card"
import { MappoolBeatmapsPanel } from "@/features/mappool/mappool-beatmaps-panel"
import { EditionSlotColorsPanel } from "@/features/mappool/edition-slot-colors-panel"
import { SuggestionsPanel } from "@/features/mappool/suggestions-panel"
import { MappoolFmRulesPanel } from "@/features/mappool/mappool-fm-rules-panel"
import { poolersFromApi } from "@/features/mappool/poolers"
import { PoolersStrip } from "@/features/mappool/poolers-strip"
import { resolveFmRules } from "@osutourney/contracts/fm-rules-inheritance"
import { DonorFeatureGateProvider } from "@/features/billing/donor-feature-gate"
import Link from "next/link"
import { MappoolDetailActions } from "@/features/mappool/mappool-detail-actions"
import { packOf, isPackOutdated, targetOf } from "@/features/mappool/mappool-detail-model"
import type { MappoolDetailPageModel } from "@/features/mappool/use-mappool-detail-page"

export function MappoolDetailView({ model }: { model: MappoolDetailPageModel }) {
  const {
    t,
    guild_id,
    edition_id,
    mappool_id,
    base,
    qc,
    editOpen,
    setEditOpen,
    tab,
    setTab,
    detail,
    edition,
    siblings,
    slotColors,
    canModify,
    canSeeSuggestions,
    canEditBeatmaps,
    donorActive,
  } = model

  if (detail.isLoading) return <LoadingState />

  if (detail.isError || !detail.data) {
    return (
      <EditionPageChrome
        title={t("dashboard:mappools.title")}
        crumb={t("dashboard:mappools.detailCrumb")}
        description={t("dashboard:mappools.description")}
      >
        <div className="dash-page">
          <EmptyState title={t("dashboard:mappools.empty")} />
          <Button variant="outline" render={<Link href={`${base}/mappools`} />}>
            {t("dashboard:mappools.backToList")}
          </Button>
        </div>
      </EditionPageChrome>
    )
  }

  const beatmaps = (Array.isArray(detail.data.beatmaps)
    ? detail.data.beatmaps
    : []) as Record<string, unknown>[]

  return (
    <DonorFeatureGateProvider donorActive={donorActive} guildId={guild_id}>
      <EditionPageChrome
        title={String(detail.data.name ?? labelOf(detail.data))}
        crumb={t("dashboard:mappools.detailCrumb")}
        description={t("dashboard:mappools.description")}
        actions={
          <MappoolDetailActions
            mappoolId={mappool_id}
            editionId={edition_id}
            listHref={`${base}/mappools`}
            published={isPoolPublished(detail.data)}
            canModify={canModify}
            onEdit={() => setEditOpen(true)}
            pack={packOf(detail.data)}
          />
        }
      >
        <div className="dash-page">
          {siblings.length > 1 ? (
            <Toolbar aria-label={t("dashboard:mappools.otherPools")}>
              {siblings.map((pool) => (
                <Button
                  key={String(pool.id)}
                  size="sm"
                  variant={String(pool.id) === mappool_id ? "default" : "outline"}
                  nativeButton={false}
                  render={<Link href={`${base}/mappools/${String(pool.id)}`} />}
                >
                  {String(pool.name)}
                </Button>
              ))}
            </Toolbar>
          ) : null}
          {packOf(detail.data).status === "failed" ? (
            <Text role="alert" style={{ color: "var(--destructive)" }}>
              <IconAlertTriangle size={14} aria-hidden /> {t("dashboard:mappools.packFailed", { error: packOf(detail.data).error })}
            </Text>
          ) : null}
          {packOf(detail.data).status === "paused" ? (
            <Text role="alert" style={{ color: "var(--destructive)" }}>
              <IconAlertTriangle size={14} aria-hidden /> {t("dashboard:mappools.packPaused")}
            </Text>
          ) : null}
          {packOf(detail.data).status === "ready" && isPackOutdated(detail.data) ? (
            <Text role="status">
              <IconAlertTriangle size={14} aria-hidden /> {t("dashboard:mappools.packOutdated")}
            </Text>
          ) : null}
          <PoolersStrip poolers={poolersFromApi(detail.data.poolers)} />
          <EditionSlotColorsPanel
            editionId={edition_id}
            settings={edition.data?.settings}
            disabled={!canModify}
          />
          {canModify ? (
            <MappoolFmRulesPanel
              mappoolId={mappool_id}
              mappoolRules={detail.data.rules}
              editionSettings={edition.data?.settings}
            />
          ) : null}
          {canSeeSuggestions ? (
            <Segmented
              aria-label={t("dashboard:mappools.viewToggle")}
              value={tab}
              onValueChange={setTab}
              options={[
                { value: "selected", label: t("dashboard:mappools.tabSelected") },
                { value: "suggestions", label: t("dashboard:mappools.tabSuggestions") },
              ]}
            />
          ) : null}
          {tab === "suggestions" && canSeeSuggestions ? (
            <SuggestionsPanel
              mappoolId={mappool_id}
              canModify={canModify}
              base={`${base}/mappools/${mappool_id}`}
              slotColors={slotColors}
              gamemode={detail.data.gamemode}
            />
          ) : (
            <MappoolBeatmapsPanel
              canEdit={canEditBeatmaps}
              canSeeFeedback={canSeeSuggestions}
              base={`${base}/mappools/${mappool_id}`}
              mappoolId={mappool_id}
              target={targetOf(detail.data)}
              title={t("dashboard:mappools.beatmaps")}
              beatmaps={beatmaps}
              loading={detail.isFetching && beatmaps.length === 0}
              slotColors={slotColors}
              gamemode={detail.data.gamemode}
              inheritedFmRules={resolveFmRules({
                mappoolRules: detail.data.rules,
                editionSettings: edition.data?.settings,
              })}
            />
          )}
          {isPoolPublished(detail.data) ? (
            <Panel>
              <Panel.Header>
                <Stack row spacing="tight" style={{ alignItems: "center" }}>
                  <IconStar size={16} aria-hidden />
                  <Text style={{ fontWeight: 600 }}>{t("common:community.mappoolReviews")}</Text>
                </Stack>
              </Panel.Header>
              <Panel.Body>
                <Thread subject={{ type: "mappool_review", key: mappool_id }} />
              </Panel.Body>
            </Panel>
          ) : null}
        </div>
        <MappoolFormDialog
          mode="edit"
          open={editOpen}
          onOpenChange={setEditOpen}
          mappool={detail.data}
          beatmaps={beatmaps}
          donorActive={donorActive}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["mappool", mappool_id] })
            void qc.invalidateQueries({ queryKey: ["mappools", edition_id] })
          }}
        />
      </EditionPageChrome>
    </DonorFeatureGateProvider>
  )
}
