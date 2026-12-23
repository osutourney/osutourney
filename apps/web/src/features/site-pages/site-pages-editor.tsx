"use client"

import { isApiError } from "@osutourney/api-client"
import {
  SITE_TEMPLATE_LIBRARY,
  editionViewKeySchema,
  type SitePageDto,
  type SiteTemplateKey,
  type SiteViewKey,
} from "@osutourney/contracts"
import {
  Badge,
  Button,
  EmptyState,
  Heading,
  Input,
  Stack,
  Switch,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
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
import "./site-pages-editor.css"

type Selection = { kind: "view"; key: SiteViewKey } | { kind: "page"; slug: string | null }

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
  const [draft, setDraft] = useState<Draft>({ slug: viewSlug("home"), title: "", published: false, bbcode: "" })
  const [slugTouched, setSlugTouched] = useState(false)

  const all = pages.data ?? []
  const custom = all.filter((page) => !page.viewKey)
  const viewPage = (key: SiteViewKey) => all.find((page) => page.viewKey === key)
  const selectedPage: SitePageDto | undefined =
    selection.kind === "view" ? viewPage(selection.key) : custom.find((page) => page.slug === selection.slug)
  const viewKey = selection.kind === "view" ? selection.key : null
  const viewName = (key: SiteViewKey) => t(`dashboard:sitePages.viewNames.${key}`)

  const library = useSiteTemplate(SITE_TEMPLATE_LIBRARY)
  const shared = useSiteTemplate(viewKey ? (`${scope.kind}:${viewKey}` as SiteTemplateKey) : null)
  const loading = pages.isLoading || (viewKey !== null && shared.isLoading)

  // Load the selected sheet into the draft whenever the selection or the saved pages change.
  const selectionKey = selection.kind === "view" ? `view:${selection.key}` : `page:${selection.slug ?? ""}`
  useEffect(() => {
    if (loading) return
    if (selection.kind === "view") {
      setDraft({
        slug: selectedPage?.slug ?? viewSlug(selection.key),
        title: selectedPage?.title ?? viewName(selection.key),
        published: selectedPage?.published ?? false,
        bbcode: selectedPage?.bbcode ?? shared.data?.source ?? "",
      })
      return
    }
    setSlugTouched(false)
    setDraft(
      selectedPage
        ? { slug: selectedPage.slug, title: selectedPage.title, published: selectedPage.published, bbcode: selectedPage.bbcode ?? "" }
        : { slug: "", title: "", published: false, bbcode: "" },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the selection or saved data change
  }, [selectionKey, loading, selectedPage?.updatedAt, shared.data?.source])

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: sitePagesKey(scope) })
    // The save is done either way: without this the public site shows it when its cache expires.
    refreshSitePages(scope.kind, scope.id).catch((error: unknown) => console.warn("site pages refresh", error))
  }

  const save = useMutation({
    mutationFn: (published: boolean) =>
      saveSitePage(scope, {
        viewKey,
        slug: draft.slug,
        title: draft.title.trim(),
        published,
        bbcode: draft.bbcode,
        seoKeywords: [],
      }),
    onSuccess: (page) => {
      notify.success(t("dashboard:sitePages.saved"))
      if (selection.kind === "page") setSelection({ kind: "page", slug: page.slug })
      invalidate()
    },
    onError: (error) => notify.error(error),
  })

  const remove = useMutation({
    mutationFn: (slug: string) => deleteSitePage(scope, slug),
    onSuccess: () => {
      notify.success(
        selection.kind === "view" ? t("dashboard:sitePages.restored") : t("dashboard:sitePages.deleted"),
      )
      if (selection.kind === "page") setSelection({ kind: "page", slug: null })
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
    if (ok && selectedPage) remove.mutate(selectedPage.slug)
  }

  const isView = selection.kind === "view"
  const canSave =
    draft.bbcode.trim().length > 0 && (isView || (draft.title.trim().length > 0 && draft.slug.length > 0))

  const status = (page: SitePageDto | undefined) =>
    !page ? (
      <Badge variant="outline">{t("dashboard:sitePages.statusDefault")}</Badge>
    ) : page.published ? (
      <Badge>{t("dashboard:common.published")}</Badge>
    ) : (
      <Badge variant="secondary">{t("dashboard:sitePages.draft")}</Badge>
    )

  // Without the published pages the editor would show defaults over someone's real work.
  if (pages.isError || library.isError || shared.isError) {
    const forbidden = isApiError(pages.error) && pages.error.status === 403
    return (
      <EmptyState
        title={t(forbidden ? "dashboard:access.noAccessTitle" : "dashboard:sitePages.loadFailed")}
        description={forbidden ? t(scope.kind === "edition" ? "dashboard:access.noAccessBody" : "dashboard:sitePages.tournamentNoAccess") : undefined}
      >
        {forbidden ? null : (
          <Button variant="outline" onClick={() => {
              void pages.refetch()
              void library.refetch()
              if (viewKey) void shared.refetch()
            }}>
            {t("status.tryAgain")}
          </Button>
        )}
      </EmptyState>
    )
  }

  return (
    <div className="site-pages-editor">
      <aside className="site-pages-editor__list">
        <Text muted className="site-pages-editor__group">{t("dashboard:sitePages.views")}</Text>
        <ul>
          {views.map((key) => (
            <li key={key}>
              <button
                type="button"
                className="site-pages-editor__item"
                data-active={selection.kind === "view" && selection.key === key}
                onClick={() => setSelection({ kind: "view", key })}
              >
                <span>{viewName(key)}</span>
                {status(viewPage(key))}
              </button>
            </li>
          ))}
        </ul>
        <Text muted className="site-pages-editor__group">{t("dashboard:sitePages.customPages")}</Text>
        <Button variant="outline" onClick={() => setSelection({ kind: "page", slug: null })}>
          {t("dashboard:sitePages.newPage")}
        </Button>
        {custom.length === 0 && !pages.isLoading ? <Text muted>{t("dashboard:sitePages.empty")}</Text> : null}
        <ul>
          {custom.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                className="site-pages-editor__item"
                data-active={selection.kind === "page" && selection.slug === page.slug}
                onClick={() => setSelection({ kind: "page", slug: page.slug })}
              >
                <span>{page.title}</span>
                {status(page)}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="site-pages-editor__form">
        {isView ? (
          <Stack spacing="tight">
            <Heading level={4}>{draft.title}</Heading>
            <Text muted>{t("dashboard:sitePages.viewHint")}</Text>
          </Stack>
        ) : (
          <Stack spacing="tight">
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
          </Stack>
        )}

        <SheetWorkbench
          code={draft.bbcode}
          onCode={(bbcode) => setDraft((d) => ({ ...d, bbcode }))}
          preview={{ source: draft.bbcode, components: library.data?.source ?? "" }}
          scope={scope}
          view={viewKey}
        />

        <Toolbar>
          {isView ? (
            <>
              <Button loading={save.isPending} disabled={!canSave} onClick={() => save.mutate(true)}>
                {t("dashboard:sitePages.publish")}
              </Button>
              <Button variant="outline" loading={save.isPending} disabled={!canSave} onClick={() => save.mutate(false)}>
                {t("dashboard:sitePages.saveDraft")}
              </Button>
              {selectedPage ? (
                <Button variant="destructive" loading={remove.isPending} onClick={() => void confirmRemove()}>
                  {t("dashboard:sitePages.restoreDefault")}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button loading={save.isPending} disabled={!canSave} onClick={() => save.mutate(draft.published)}>
                {t("dashboard:common.save")}
              </Button>
              {selectedPage ? (
                <Button variant="destructive" loading={remove.isPending} onClick={() => void confirmRemove()}>
                  {t("dashboard:common.delete")}
                </Button>
              ) : null}
            </>
          )}
        </Toolbar>
      </section>
    </div>
  )
}
