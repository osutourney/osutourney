"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Button,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { ListPagination } from "@/components/list-pagination"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import {
  createPresentToken,
  createReveal,
  deleteReveal,
  generateSlideTemplate,
  generateSlides,
  getReveal,
  patchReveal,
  patchSlide,
  publishReveal,
  reorderSlides,
  searchReveals,
} from "@/features/reveals/api"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { EntityThumb } from "@/components/entity"
import { asPagedList } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"

export default function RevealsManagerPage() {
  const { t } = useSiteI18n()
  const { lng, edition_id } = useParams<{ lng: string; edition_id: string }>()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const paging = useListPage()
  useEditionRealtime(edition_id, ["reveals", "reveal"], ["reveal"])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const revealRoom = useMemo(
    () => (selectedId ? { room: `reveal:${selectedId}` as const } : null),
    [selectedId],
  )
  useRealtimeRoom(revealRoom, () => {
    void qc.invalidateQueries({ queryKey: ["reveal", selectedId] })
    void qc.invalidateQueries({ queryKey: ["reveals", edition_id] })
  })
  const [presentUrl, setPresentUrl] = useState<string | null>(null)
  const [slideTitle, setSlideTitle] = useState("")

  const query = useQuery({
    queryKey: ["reveals", edition_id, paging.page, paging.limit],
    queryFn: () =>
      searchReveals({
        edition_id,
        page: paging.page,
        limit: paging.limit,
      }),
  })
  const page = asPagedList(query.data, paging.limit)
  const detail = useQuery({
    queryKey: ["reveal", selectedId],
    queryFn: () => getReveal(selectedId!),
    enabled: Boolean(selectedId),
  })

  const create = useMutation({
    mutationFn: () => createReveal({ edition_id, name: t("dashboard:reveals.defaultName", { n: page.meta.total + 1 }) }),
    onSuccess: () => {
      notify.success(t("dashboard:reveals.revealCreated"))
      void qc.invalidateQueries({ queryKey: ["reveals", edition_id] })
    },
    onError: (e) => notify.error(e),
  })

  const rows = page.items
  const slides = (Array.isArray(detail.data?.slides) ? detail.data?.slides : []) as Record<
    string,
    unknown
  >[]

  function moveSlide(index: number, dir: -1 | 1) {
    if (!selectedId) return
    const next = [...slides]
    const target = index + dir
    if (target < 0 || target >= next.length) return
    const tmp = next[index]!
    next[index] = next[target]!
    next[target] = tmp
    const ids = next.map((s) => String(s.id)).filter(Boolean)
    void reorderSlides(selectedId, ids)
      .then(() => {
        notify.success(t("dashboard:reveals.reordered"))
        void qc.invalidateQueries({ queryKey: ["reveal", selectedId] })
      })
      .catch((e) => notify.error(e))
  }

  return (
    <EditionPageChrome
        title={t("dashboard:reveals.title")}
      crumb={t("dashboard:reveals.title")}
        description={t("dashboard:reveals.description")}
        actions={
          <Button onClick={() => create.mutate()} loading={create.isPending}>
            {t("dashboard:reveals.create")}
          </Button>
        }
      >
      <div className="dash-reveal-list">
      <Stack spacing="tight">
      <DataTable
        wrapClassName="dash-reveal-list__box"
        loading={query.isLoading}
        error={query.error ? String(query.error) : null}
        rows={rows}
        emptyTitle={t("dashboard:reveals.empty")}
        columns={[
          {
            key: "icon",
            header: "",
            cell: (row) => <EntityThumb kind="icon" name={labelOf(row)} />,
          },
          { key: "name", header: t("dashboard:reveals.colReveal"), cell: (row) => labelOf(row) },
          {
            key: "slides",
            header: t("dashboard:reveals.slides"),
            className: "dash-reveal-list__table-head",
            cell: (row) => String(row.slideCount ?? row.slide_count ?? "—"),
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            className: "dash-reveal-list__table-head-2",
            cell: (row) => <StatusChip status={String(row.status ?? "draft")} />,
          },
        ]}
        actions={(row) => (
          <Toolbar>
            <Button size="sm" onClick={() => setSelectedId(String(row.id))}>
              {t("dashboard:reveals.slides")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void (async () => {
                  const next = await feedback.prompt({
                    title: t("dashboard:reveals.renameReveal"),
                    defaultValue: labelOf(row),
                  })
                  if (!next) return
                  const done = notify.pending(t("dashboard:common.renaming"))
                  try {
                    await patchReveal(String(row.id), { name: next })
                    done()
                    notify.success(t("dashboard:common.renamed"))
                    void qc.invalidateQueries({ queryKey: ["reveals", edition_id] })
                  } catch (e) {
                    done()
                    notify.error(e)
                  }
                })()
              }}
            >
              {t("dashboard:common.rename")}
            </Button>
            <Button
              size="sm"
              onClick={() =>
                void publishReveal(String(row.id))
                  .then(() => notify.success(t("dashboard:competition.published")))
                  .catch((e) => notify.error(e))
              }
            >
              {t("dashboard:reveals.publish")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void createPresentToken(String(row.id))
                  .then((res) => {
                    const token = String((res as { token?: string }).token ?? "")
                    if (!token) {
                      notify.error(t("dashboard:reveals.noToken"))
                      return
                    }
                    const url = `/${lng}/reveals/present/${token}`
                    setPresentUrl(url)
                    notify.success(t("dashboard:reveals.presentTokenCreated"))
                  })
                  .catch((e) => notify.error(e))
              }
            >
              {t("dashboard:reveals.presentToken")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                void (async () => {
                  const ok = await feedback.confirm({
                    title: t("dashboard:reveals.deleteReveal"),
                    description: labelOf(row),
                    destructive: true,
                  })
                  if (!ok) return
                  const done = notify.pending(t("dashboard:common.deleting"))
                  try {
                    await deleteReveal(String(row.id))
                    done()
                    notify.success(t("dashboard:common.deleted"))
                    if (selectedId === String(row.id)) setSelectedId(null)
                    void qc.invalidateQueries({ queryKey: ["reveals", edition_id] })
                  } catch (e) {
                    done()
                    notify.error(e)
                  }
                })()
              }}
            >
              {t("dashboard:common.delete")}
            </Button>
          </Toolbar>
        )}
      />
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
      </div>

      {presentUrl ? (
        <Text>
          {t("dashboard:reveals.presentUrl")} <Link href={presentUrl}>{presentUrl}</Link>
        </Text>
      ) : null}

      {selectedId ? (
        <Panel>
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>
              {t("dashboard:reveals.slidesOf", { name: String(detail.data?.name ?? selectedId) })}
            </Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <Toolbar>
                <Button
                  onClick={() =>
                    void generateSlides(selectedId)
                      .then(() => {
                        notify.success(t("dashboard:reveals.slidesGenerated"))
                        void qc.invalidateQueries({ queryKey: ["reveal", selectedId] })
                      })
                      .catch((e) => notify.error(e))
                  }
                >
                  {t("dashboard:reveals.generateSlides")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void generateSlideTemplate(selectedId, "MapPool")
                      .then(() => {
                        notify.success(t("dashboard:reveals.templateSlidesAdded"))
                        void qc.invalidateQueries({ queryKey: ["reveal", selectedId] })
                      })
                      .catch((e) => notify.error(e))
                  }
                >
                  {t("dashboard:reveals.templateMappool")}
                </Button>
                <Input
                  value={slideTitle}
                  onChange={(e) => setSlideTitle(e.target.value)}
                  placeholder={t("dashboard:reveals.slideTitlePlaceholder")}
                />
              </Toolbar>
              {detail.isLoading ? <Text muted>{t("dashboard:common.loading")}</Text> : null}
              {slides.length === 0 && !detail.isLoading ? (
                <Text muted>{t("dashboard:reveals.noSlidesYet")}</Text>
              ) : null}
              <DataTable
                rows={slides}
                emptyTitle={t("dashboard:reveals.emptySlides")}
                columns={[
                  {
                    key: "title",
                    header: t("dashboard:reveals.slide"),
                    cell: (slide) => {
                      const i = slides.findIndex((s) => String(s.id) === String(slide.id))
                      return `${i + 1}. ${String(slide.title ?? slide.type ?? slide.id)}`
                    },
                  },
                ]}
                actions={(slide) => {
                  const i = slides.findIndex((s) => String(s.id) === String(slide.id))
                  return (
                    <Toolbar>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t("dashboard:reveals.moveUp")}
                        disabled={i <= 0}
                        onClick={() => moveSlide(i, -1)}
                      >
                        ↑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t("dashboard:reveals.moveDown")}
                        disabled={i < 0 || i >= slides.length - 1}
                        onClick={() => moveSlide(i, 1)}
                      >
                        ↓
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void (async () => {
                            const title =
                              slideTitle.trim() ||
                              (await feedback.prompt({
                                title: t("dashboard:reveals.slideTitle"),
                                defaultValue: String(slide.title ?? ""),
                              }))
                            if (!title?.trim() || !selectedId) return
                            const done = notify.pending(t("dashboard:reveals.updatingSlide"))
                            try {
                              await patchSlide(selectedId, String(slide.id), {
                                title: title.trim(),
                              })
                              done()
                              notify.success(t("dashboard:reveals.slideUpdated"))
                              setSlideTitle("")
                              void qc.invalidateQueries({ queryKey: ["reveal", selectedId] })
                            } catch (e) {
                              done()
                              notify.error(e)
                            }
                          })()
                        }}
                      >
                        {t("dashboard:reveals.editTitle")}
                      </Button>
                    </Toolbar>
                  )
                }}
              />
            </Stack>
          </Panel.Body>
        </Panel>
      ) : null}
        </EditionPageChrome>
  )
}
