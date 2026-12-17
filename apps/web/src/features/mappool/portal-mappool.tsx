"use client"

import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  LoadingState,
  Panel,
  sortBySlot,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  BeatmapCard,
  mpCommandsForBeatmapRows,
  poolCoverUrl,
  poolMappackUrl,
  poolStarSpread,
} from "@/features/mappool/beatmap-card"
import { poolersFromApi } from "@/features/mappool/poolers"
import { PoolersStrip } from "@/features/mappool/poolers-strip"
import { SlotCountChips } from "@/features/mappool/slot-counts"
import { asPagedList } from "@/lib/paged-list"
import { listSiteMappoolBeatmaps } from "@/features/site/api"
import "./beatmap-card.css"

type Row = Record<string, unknown>

/** Fetches + sorts the published beatmaps of a pool. */
export function useSiteMappoolBeatmaps(
  mappoolId: string,
  initialBeatmaps?: unknown,
  page?: number,
  limit = 20,
) {
  const paged = page != null
  const query = useQuery({
    queryKey: ["site-mappool-beatmaps", mappoolId, page ?? "all", limit],
    queryFn: () =>
      listSiteMappoolBeatmaps(
        mappoolId,
        paged ? { page: String(page), limit: String(limit) } : undefined,
      ),
    initialData: !paged || page === 1 ? (initialBeatmaps ?? undefined) : undefined,
  })
  const envelope = useMemo(() => asPagedList<Row>(query.data, limit), [query.data, limit])
  const beatmaps = useMemo(
    () => sortBySlot(envelope.items, (row) => String(row.slot ?? "")),
    [envelope.items],
  )
  return { query, beatmaps, page: envelope }
}

function CopyAllMpButton({
  beatmaps,
  mappoolId,
  complete,
  lng,
}: {
  beatmaps: Row[]
  mappoolId?: string
  complete: boolean
  lng?: string
}) {
  const { t } = useSiteI18n(lng)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const commands = complete ? mpCommandsForBeatmapRows(beatmaps) : ""
  if (complete && !commands) return null
  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy}
      onClick={() => {
        void (async () => {
          setBusy(true)
          try {
            let rows = beatmaps
            if (!complete && mappoolId) {
              const all = await listSiteMappoolBeatmaps(mappoolId)
              rows = sortBySlot(asPagedList<Row>(all).items, (row) => String(row.slot ?? ""))
            }
            const text = mpCommandsForBeatmapRows(rows)
            if (!text) return
            await navigator.clipboard?.writeText(text)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          } finally {
            setBusy(false)
          }
        })()
      }}
    >
      {copied ? t("dashboard:mappools.mpCopied") : t("dashboard:mappools.copyAllMp")}
    </Button>
  )
}

export function PortalBeatmapGrid({
  beatmaps,
  slotColors,
  lng,
}: {
  beatmaps: Row[]
  slotColors?: Record<string, string> | null
  lng?: string
}) {
  const { t } = useSiteI18n(lng)
  if (beatmaps.length === 0) {
    return <EmptyState title={t("dashboard:mappools.emptyBeatmaps")} />
  }
  return (
    <div className="beatmap-card-grid">
      {beatmaps.map((bm) => (
        <BeatmapCard
          key={String(bm.id)}
          beatmap={bm}
          variant="portal"
          lng={lng}
          slotColors={slotColors}
        />
      ))}
    </div>
  )
}

/** Header meta line: count · SR range · mappack · copy-all. */
export function PortalMappoolMeta({
  pool,
  beatmaps,
  loaded,
  lng,
  slotColors,
  total,
  mappoolId,
}: {
  pool: Row
  beatmaps: Row[]
  loaded: boolean
  lng?: string
  slotColors?: Record<string, string> | null
  total?: number
  mappoolId?: string
}) {
  const { t } = useSiteI18n(lng)
  const spread = poolStarSpread(beatmaps)
  const mappack = poolMappackUrl(pool)
  const count = total ?? (loaded ? beatmaps.length : (pool.beatmapCount as number | undefined))
  return (
    <div className="portal-mappool__meta">
      {count != null ? (
        <Text muted>
          {String(count)} {t("dashboard:mappools.beatmaps")}
        </Text>
      ) : null}
      {spread ? (
        <Text muted>
          ★ {spread.min.toFixed(2)} – {spread.max.toFixed(2)}
        </Text>
      ) : null}
      {loaded ? <SlotCountChips beatmaps={beatmaps} slotColors={slotColors} /> : null}
      {mappack ? (
        <Button
          size="sm"
          variant="ghost"
          render={<a href={mappack} target="_blank" rel="noreferrer" />}
        >
          {t("dashboard:mappools.mappack")}
        </Button>
      ) : null}
      {loaded ? (
        <CopyAllMpButton
          beatmaps={beatmaps}
          mappoolId={mappoolId}
          complete={total == null || total <= beatmaps.length}
          lng={lng}
        />
      ) : null}
      <PoolersStrip poolers={poolersFromApi(pool.poolers)} lng={lng} />
    </div>
  )
}

/** Collapsible pool section for the public mappools list. */
export function PortalMappoolSection({
  pool,
  detailHref,
  slotColors,
  lng,
  defaultOpen = true,
}: {
  pool: Row
  detailHref: string
  slotColors?: Record<string, string> | null
  lng?: string
  defaultOpen?: boolean
}) {
  const { t } = useSiteI18n(lng)
  const [open, setOpen] = useState(defaultOpen)
  const mappoolId = String(pool.id ?? "")
  const { query, beatmaps } = useSiteMappoolBeatmaps(mappoolId)
  const cover = poolCoverUrl({ ...pool, beatmaps })

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Panel variant="glass" className="portal-mappool">
        <Panel.Header>
          <div className="portal-mappool__hero">
            {cover ? (
              <img className="portal-mappool__banner" src={cover} alt="" loading="lazy" />
            ) : null}
            <div className="portal-mappool__head">
              <CollapsibleTrigger className="portal-mappool__trigger">
                <span className="portal-mappool__name">{labelOf(pool)}</span>
              </CollapsibleTrigger>
              <PortalMappoolMeta
                pool={pool}
                beatmaps={beatmaps}
                loaded={query.isSuccess}
                lng={lng}
                slotColors={slotColors}
              />
              <Button size="sm" variant="secondary" render={<Link href={detailHref} />}>
                {t("dashboard:common.open")}
              </Button>
            </div>
          </div>
        </Panel.Header>
        <CollapsibleContent>
          <Panel.Body>
            {query.isLoading ? (
              <LoadingState>{t("common.loading")}</LoadingState>
            ) : (
              <PortalBeatmapGrid beatmaps={beatmaps} slotColors={slotColors} lng={lng} />
            )}
          </Panel.Body>
        </CollapsibleContent>
      </Panel>
    </Collapsible>
  )
}
