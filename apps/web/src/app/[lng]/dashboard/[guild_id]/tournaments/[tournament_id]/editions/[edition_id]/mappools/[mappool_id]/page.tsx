"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Button, EmptyState, LoadingState, Panel, Segmented, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconAlertTriangle, IconDownload, IconPackage, IconStar } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { asRecord } from "@/lib/format-record"
import { rowsOf } from "@/lib/paged-list"
import { Thread } from "@/features/community/thread"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { RowMenu } from "@/components/list-row"
import {
  deleteMappool,
  generatePack,
  getPackLink,
  getMappool,
  listMappools,
  setMappoolVisibility,
} from "@/features/mappool/api"
import { MappoolFormDialog } from "@/features/mappool/mappool-form-dialog"
import { isPoolPublished } from "@/features/mappool/beatmap-card"
import { MappoolBeatmapsPanel } from "@/features/mappool/mappool-beatmaps-panel"
import { EditionSlotColorsPanel } from "@/features/mappool/edition-slot-colors-panel"
import { SuggestionsPanel } from "@/features/mappool/suggestions-panel"
import { MappoolFmRulesPanel } from "@/features/mappool/mappool-fm-rules-panel"
import { poolersFromApi } from "@/features/mappool/poolers"
import { PoolersStrip } from "@/features/mappool/poolers-strip"
import { resolveFmRules } from '@osutourney/contracts/fm-rules-inheritance';
import { getGuildBilling } from "@/features/billing/api"
import {
  DonorFeatureGateProvider,
  PremiumBadge,
  useRequireDonor,
} from "@/features/billing/donor-feature-gate"
import { getEdition } from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useState } from "react"

function packOf(pool: unknown) {
  const rules = asRecord(asRecord(pool)?.rules) ?? {}
  return {
    status: String(rules.mappackStatus ?? ""),
    error: String(rules.mappackError ?? ""),
    maps: String(rules.mappackMaps ?? ""),
  }
}

/** What the pool aims at, as saved in its rules. */
function targetOf(pool: unknown) {
  const rules = asRecord(asRecord(pool)?.rules) ?? {}
  return {
    poolSize: Number(rules.poolSize) || undefined,
    starRating: Number(rules.targetStarRating) || undefined,
  }
}

/** The maps changed since the pack was built. */
function isPackOutdated(pool: unknown) {
  const beatmaps = asRecord(pool)?.beatmaps
  if (!Array.isArray(beatmaps)) return false
  const ids = beatmaps.map((map) => Number(asRecord(map)?.osuBeatmapId))
  return mappackSignatureOf(ids) !== packOf(pool).maps
}

const mappackSignatureOf = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b).join(",")

function MappoolDetailActions({
  mappoolId,
  editionId,
  listHref,
  published,
  canModify,
  onEdit,
  pack,
}: {
  /** The mappack of the pool: where it is and how its last build went. */
  pack: { status: string }
  mappoolId: string
  editionId: string
  listHref: string
  published: boolean
  canModify: boolean
  onEdit: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const router = useRouter()
  const qc = useQueryClient()
  const requireDonor = useRequireDonor()

  return (
    <Toolbar className="dash-page__toolbar">
      <StatusChip
        status={published ? "published" : "draft"}
        label={published ? t("dashboard:common.published") : t("dashboard:mappools.draft")}
      />
      {pack.status === "ready" ? (
        <IconAction
          variant="outline"
          label={t("dashboard:mappools.downloadPack")}
          onClick={() => {
            void getPackLink(mappoolId)
              .then(({ url }) => window.location.assign(url))
              .catch((e) => notify.error(e))
          }}
        >
          <IconDownload size={16} />
        </IconAction>
      ) : null}
      {canModify ? (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const next = !published
              return setMappoolVisibility(mappoolId, next)
                .then(() => {
                  notify.success(
                    next
                      ? t("dashboard:competition.published")
                      : t("dashboard:mappools.unpublished"),
                  )
                  void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
                  void qc.invalidateQueries({ queryKey: ["mappools", editionId] })
                })
                .catch((e) => notify.error(e))
            }}
          >
            {published ? t("dashboard:mappools.unpublish") : t("dashboard:mappools.publish")}
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit}>
            {t("dashboard:common.edit")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            loading={pack.status === "building"}
            onClick={() =>
              requireDonor(() => {
                void generatePack(mappoolId)
                  .then(() => {
                    notify.success(t("dashboard:mappools.packJobQueued"))
                    void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
                  })
                  .catch((e) => notify.error(e))
              })
            }
          >
            <IconPackage size={14} aria-hidden />
            <Stack as="span" row spacing="tight" style={{ alignItems: "center" }}>
              <span>{t("dashboard:mappools.generatePack")}</span>
              <PremiumBadge />
            </Stack>
          </Button>
          <RowMenu
            label={t("dashboard:common.actions")}
            actions={[
              {
                key: "delete",
                label: t("dashboard:common.delete"),
                destructive: true,
                onSelect: () => {
                  void (async () => {
                    const ok = await feedback.confirm({
                      title: t("dashboard:mappools.deleteMappool"),
                      destructive: true,
                    })
                    if (!ok) return
                    try {
                      await deleteMappool(mappoolId)
                      notify.success(t("dashboard:common.deleted"))
                      router.push(listHref)
                    } catch (e) {
                      notify.error(e)
                    }
                  })()
                },
              },
            ]}
          />
        </>
      ) : null}
    </Toolbar>
  )
}

export default function MappoolDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, mappool_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    mappool_id: string
  }>()
  const base = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const qc = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [tab, setTab] = useState<"selected" | "suggestions">("selected")
  useEditionRealtime(edition_id, ["mappool", mappool_id], ["mappool", "beatmap"])

  const detail = useQuery({
    queryKey: ["mappool", mappool_id],
    queryFn: () => getMappool(mappool_id),
    // The worker builds the pack: ask again until it says how it went.
    refetchInterval: (query) => (packOf(query.state.data).status === "building" ? 5000 : false),
  })

  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const pools = useQuery({ queryKey: ["mappools", edition_id], queryFn: () => listMappools(edition_id) })
  const siblings = rowsOf(pools.data)
  const slotColors = resolveSlotColors(readEditionSettings(edition.data?.settings))
  const canModify = useEditionCan(edition_id, ["modifyMappools"])
  const canSeeSuggestions = useEditionCan(edition_id, ["viewHiddenMappools"])
  const canEditBeatmaps = useEditionCan(edition_id, ["modifyMappools", "modifyOwnMappedBeatmaps"])
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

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
