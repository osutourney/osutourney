"use client"

import { IconTrash } from "@tabler/icons-react"
import { isApiError } from "@osutourney/api-client"
import { editionViewKeySchema, type SitePageDto, type SiteViewKey } from '@osutourney/contracts/site-pages';
import { type SiteTemplateKey } from '@osutourney/contracts/site-templates';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingState,
  Switch,
  Text,
  IconButton,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { StatusChip } from "@/components/status-chip"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SheetPicker } from "./sheet-picker"
import { SheetWorkbench } from "./sheet-workbench"
import {
  deleteSitePage,
  listSitePages,
  saveSitePage,
  sitePagesKey,
  type SitePagesScope,
} from "./site-pages-api"
import { refreshSitePages } from "./refresh-site-pages"
import { useSiteTemplate } from "./use-site-template"
import { useUnsavedGuard } from "./use-unsaved-guard"

type Selection = { kind: "view"; key: SiteViewKey } | { kind: "page"; slug: string | null }

const keyOf = (item: Selection) => (item.kind === "view" ? `view:${item.key}` : `page:${item.slug ?? ""}`)

type Draft = { slug: string; title: string; published: boolean; bbcode: string }

function slugFromTitle(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
}

/** Slug of the page that stores a view's sheet (`match_detail` → `view-match-detail`). */
const viewSlug = (key: SiteViewKey) => `view-${key.replace(/_/g, "-")}`

/**
 * Sheet editor for the public site: every view (shared template until staff publish their
 * own) and custom pages, with live diagnostics, the real data of the view and a preview at
 * phone, tablet and desktop widths.
 */
export function SitePagesEditor({ scope }: { scope: SitePagesScope }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const pages = useQuery({ queryKey: sitePagesKey(scope), queryFn: () => listSitePages(scope) })
  const views: SiteViewKey[] = scope.kind === "edition" ? [...editionViewKeySchema.options] : ["home"]
  const [selection, setSelection] = useState<Selection>({ kind: "view", key: "home" })
  /** Unsaved changes of each sheet, so opening another one loses nothing. */
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [slugTouched, setSlugTouched] = useState(false)

  const all = pages.data ?? []
  const custom = all.filter((page) => !page.viewKey)
  const viewPage = (key: SiteViewKey) => all.find((page) => page.viewKey === key)
  const selectedPage: SitePageDto | undefined =
    selection.kind === "view" ? viewPage(selection.key) : custom.find((page) => page.slug === selection.slug)
  const viewKey = selection.kind === "view" ? selection.key : null
  const viewName = (key: SiteViewKey) => t(`dashboard:sitePages.viewNames.${key}`)

  const shared = useSiteTemplate(viewKey ? (`${scope.kind}:${viewKey}` as SiteTemplateKey) : null)
  const loading = pages.isLoading || (viewKey !== null && shared.isLoading)

  const selectionKey = keyOf(selection)
  const saved: Draft = {
    slug: selectedPage?.slug ?? (viewKey ? viewSlug(viewKey) : ""),
    title: selectedPage?.title ?? (viewKey ? viewName(viewKey) : ""),
    published: selectedPage?.published ?? false,
    bbcode: selectedPage?.bbcode ?? (viewKey ? (shared.data?.source ?? "") : ""),
  }
  const draft = drafts[selectionKey] ?? saved
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const setDraft = (change: (draft: Draft) => Draft) =>
    setDrafts((every) => ({ ...every, [selectionKey]: change(every[selectionKey] ?? saved) }))
  const dropDraft = (key: string) =>
    setDrafts((every) => {
      const rest = { ...every }
      delete rest[key]
      return rest
    })
  const select = (next: Selection) => {
    // Text typed and undone is not a change.
    if (!dirty) dropDraft(selectionKey)
    setSlugTouched(false)
    setSelection(next)
  }

  const unsaved = dirty || Object.keys(drafts).some((key) => key !== selectionKey)
  useUnsavedGuard(unsaved)

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: sitePagesKey(scope) })
    // The save is done either way: without this the public site shows it when its cache expires.
    refreshSitePages(scope.kind, scope.id).catch((error: unknown) => console.warn("site pages refresh", error))
  }

  const save = useMutation({
    mutationFn: (input: { key: string; viewKey: SiteViewKey | null; draft: Draft; published: boolean }) =>
      saveSitePage(scope, {
        viewKey: input.viewKey,
        slug: input.draft.slug,
        title: input.draft.title.trim(),
        published: input.published,
        bbcode: input.draft.bbcode,
        seoKeywords: [],
      }),
    onSuccess: (page, input) => {
      notify.success(t("dashboard:sitePages.saved"))
      qc.setQueryData<SitePageDto[]>(sitePagesKey(scope), (rows = []) =>
        rows.some((row) => row.id === page.id) ? rows.map((row) => (row.id === page.id ? page : row)) : [...rows, page],
      )
      dropDraft(input.key)
      if (!input.viewKey) setSelection((now) => (keyOf(now) === input.key ? { kind: "page", slug: page.slug } : now))
      invalidate()
    },
    onError: (error) => notify.error(error),
  })

  const remove = useMutation({
    mutationFn: (input: { key: string; page: SitePageDto }) => deleteSitePage(scope, input.page.slug),
    onSuccess: (_, { key, page }) => {
      notify.success(page.viewKey ? t("dashboard:sitePages.restored") : t("dashboard:sitePages.deleted"))
      qc.setQueryData<SitePageDto[]>(sitePagesKey(scope), (rows = []) => rows.filter((row) => row.id !== page.id))
      dropDraft(key)
      if (!page.viewKey) setSelection((now) => (keyOf(now) === key ? { kind: "page", slug: null } : now))
      invalidate()
    },
    onError: (error) => notify.error(error),
  })

  async function confirmRemove() {
    const restoring = selection.kind === "view"
    const ok = await feedback.confirm({
      title: restoring ? t("dashboard:sitePages.restoreTitle") : t("dashboard:sitePages.deleteTitle"),
      description: restoring ? t("dashboard:sitePages.restoreBody") : t("dashboard:sitePages.deleteBody"),
      destructive: true,
      confirmLabel: restoring ? t("dashboard:sitePages.restoreDefault") : t("dashboard:common.delete"),
    })
    if (ok && selectedPage) remove.mutate({ key: selectionKey, page: selectedPage })
  }

  const isView = selection.kind === "view"
  const canSave =
    !loading && draft.bbcode.trim().length > 0 && (isView || (draft.title.trim().length > 0 && draft.slug.length > 0))

  const submit = (published: boolean) => save.mutate({ key: selectionKey, viewKey, draft, published })

  const status = (page: SitePageDto | undefined) => {
    if (!page) return <Badge variant="outline">{t("dashboard:sitePages.statusDefault")}</Badge>
    if (page.published) {
      return <StatusChip status="published" label={t(page.viewKey ? "dashboard:sitePages.statusCustom" : "dashboard:common.published")} />
    }
    return <StatusChip status="draft" label={t("dashboard:sitePages.draft")} />
  }

  const unsavedBadge = (item: Selection) => {
    const key = keyOf(item)
    return (key === selectionKey ? dirty : key in drafts) ? (
      <StatusChip status="pending" label={t("dashboard:sitePages.unsaved")} />
    ) : null
  }

  // Without the published pages the editor would show defaults over someone's real work.
  if (pages.isError || shared.isError) {
    const forbidden = isApiError(pages.error) && pages.error.status === 403
    return (
      <EmptyState
        title={t(forbidden ? "dashboard:access.noAccessTitle" : "dashboard:sitePages.loadFailed")}
        description={forbidden ? t(scope.kind === "edition" ? "dashboard:access.noAccessBody" : "dashboard:sitePages.tournamentNoAccess") : undefined}
      >
        {forbidden ? null : (
          <Button variant="outline" onClick={() => {
              void pages.refetch()
              if (viewKey) void shared.refetch()
            }}>
            {t("status.tryAgain")}
          </Button>
        )}
      </EmptyState>
    )
  }

  const publishable = canSave && (dirty || Boolean(selectedPage && !selectedPage.published))
  // Ctrl+S never changes whether a sheet is published.
  const savesPublished = isView ? Boolean(selectedPage?.published) : draft.published

  const pageItem = (item: Selection, label: string, page: SitePageDto | undefined) => ({
    key: keyOf(item),
    label,
    status: unsavedBadge(item) ?? status(page),
    onSelect: () => select(item),
  })

  const picker = (
    <SheetPicker
      current={draft.title || t("dashboard:sitePages.newPage")}
      active={selectionKey}
      groups={[
        {
          label: t("dashboard:sitePages.views"),
          items: views.map((key) => pageItem({ kind: "view", key }, viewName(key), viewPage(key))),
        },
        {
          label: t("dashboard:sitePages.customPages"),
          items: [
            {
              key: keyOf({ kind: "page", slug: null }),
              label: t("dashboard:sitePages.newPage"),
              onSelect: () => select({ kind: "page", slug: null }),
            },
            ...custom.map((page) => pageItem({ kind: "page", slug: page.slug }, page.title, page)),
          ],
        },
      ]}
    />
  )

  const actions = isView ? (
    <>
      {unsavedBadge(selection) ?? status(selectedPage)}
      {/* A view nobody changed keeps the default template, and its future improvements. */}
      {publishable ? (
        <Button size="sm" loading={save.isPending} onClick={() => submit(true)}>
          {t("dashboard:sitePages.publish")}
        </Button>
      ) : null}
      {/* There is one copy of each sheet: a draft of a published one would take it off the site. */}
      {dirty && !selectedPage?.published ? (
        <Button size="sm" variant="outline" loading={save.isPending} disabled={!canSave} onClick={() => submit(false)}>
          {t("dashboard:sitePages.saveDraft")}
        </Button>
      ) : null}
      {selectedPage ? (
        <Button size="sm" variant="destructive" loading={remove.isPending} onClick={() => void confirmRemove()}>
          {t("dashboard:sitePages.restoreDefault")}
        </Button>
      ) : null}
    </>
  ) : (
    <>
      {unsavedBadge(selection) ?? status(selectedPage)}
      {dirty ? (
        <Button size="sm" loading={save.isPending} disabled={!canSave} onClick={() => submit(draft.published)}>
          {t("dashboard:common.save")}
        </Button>
      ) : null}
      {selectedPage ? (
        <IconButton variant="ghost" size="icon-sm" loading={remove.isPending} onClick={() => void confirmRemove()} aria-label={t("dashboard:common.delete")}><IconTrash aria-hidden /></IconButton>
      ) : null}
    </>
  )

  const header = isView ? (
    <Text muted>{t(selectedPage?.published ? "dashboard:sitePages.customHint" : "dashboard:sitePages.viewHint")}</Text>
  ) : (
    <>
      <FormField label={t("dashboard:sitePages.pageTitle")}>
        <Input
          value={draft.title}
          maxLength={128}
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              title: e.target.value,
              slug: !selectedPage && !slugTouched ? slugFromTitle(e.target.value) : d.slug,
            }))
          }
        />
      </FormField>
      <FormField label={t("dashboard:sitePages.slug")} description={t("dashboard:sitePages.slugHint")}>
        <Input
          value={draft.slug}
          maxLength={64}
          disabled={Boolean(selectedPage)}
          onChange={(e) => {
            setSlugTouched(true)
            setDraft((d) => ({ ...d, slug: slugFromTitle(e.target.value) }))
          }}
        />
      </FormField>
      <FormField label={t("dashboard:sitePages.published")}>
        <Switch checked={draft.published} onCheckedChange={(published) => setDraft((d) => ({ ...d, published }))} />
      </FormField>
    </>
  )

  if (loading) return <LoadingState />

  return (
    <SheetWorkbench
      code={draft.bbcode}
      onCode={(bbcode) => setDraft((d) => ({ ...d, bbcode }))}
      scope={scope}
      view={viewKey}
      docKey={selectionKey}
      title={draft.title}
      picker={picker}
      actions={actions}
      header={header}
      onSave={dirty && canSave && !save.isPending ? () => submit(savesPublished) : undefined}
    />
  )
}
