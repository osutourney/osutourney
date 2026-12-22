"use client"

import { isApiError } from "@osutourney/api-client"
import {
  BBX_EDITION_VIEWS,
  BBX_SITE_ACTIONS,
  SITE_PAGE_BBCODE_MAX,
  editionViewKeySchema,
  type SitePageDto,
  type SiteViewKey,
} from "@osutourney/contracts"
import {
  SITE_COMPONENTS,
  defaultEditionTemplate,
  defaultTournamentTemplate,
} from "@osutourney/site-templates"
import {
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  Heading,
  Input,
  Stack,
  Switch,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiGet } from "@/lib/api"
import { BbxPreview, useBbxlang } from "./bbx-preview"
import { bbxMessages, contextOrigin, resolveLabels } from "./bbx-sheet"
import {
  deleteSitePage,
  listSitePages,
  saveSitePage,
  sitePagesKey,
  type SitePagesScope,
} from "./site-pages-api"
import { refreshSitePages } from "./refresh-site-pages"
import "./site-pages-editor.css"

type Selection = { kind: "view"; key: SiteViewKey } | { kind: "page"; slug: string | null }

type Draft = { slug: string; title: string; published: boolean; bbcode: string }

const WIDTHS = [
  { value: 375, label: "dashboard:sitePages.width375" },
  { value: 768, label: "dashboard:sitePages.width768" },
  { value: 1280, label: "dashboard:sitePages.width1280" },
] as const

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

function defaultSheet(scope: SitePagesScope, key: SiteViewKey): string {
  if (scope.kind === "tournament") return defaultTournamentTemplate("home")
  return defaultEditionTemplate(key as Parameters<typeof defaultEditionTemplate>[0])
}

/** Data the preview renders with: the real context of the view (drafts included, `me` of the editor). */
function useSheetContext(scope: SitePagesScope, view: SiteViewKey | null, lng: string, entityId: string) {
  const editionView = scope.kind === "edition" ? (view ?? "rules") : null
  const id = entityId.trim()
  const query = new URLSearchParams({ lng: lng === "en" ? "en" : "es", preview: "1" })
  if (editionView) query.set("view", editionView)
  if (editionView && BBX_EDITION_VIEWS[editionView as keyof typeof BBX_EDITION_VIEWS]?.entity && /^\d+$/.test(id)) {
    query.set("id", id)
  }
  const path =
    scope.kind === "edition"
      ? `/bbx/editions/${encodeURIComponent(scope.id)}/context?${query}`
      : `/bbx/tournaments/${encodeURIComponent(scope.id)}/context?view=home&lng=${query.get("lng")}`
  return useQuery({
    queryKey: ["bbx-editor-context", path],
    queryFn: () => apiGet<Record<string, unknown>>(path),
    staleTime: 30_000,
  })
}

/**
 * Sheet editor for the public site: every view (default template until staff publish their
 * own) and custom pages, with live diagnostics, the real data of the view and a preview at
 * phone, tablet and desktop widths.
 */
export function SitePagesEditor({ scope }: { scope: SitePagesScope }) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const bbx = useBbxlang()
  const pages = useQuery({ queryKey: sitePagesKey(scope), queryFn: () => listSitePages(scope) })
  const views: SiteViewKey[] = scope.kind === "edition" ? [...editionViewKeySchema.options] : ["home"]
  const [selection, setSelection] = useState<Selection>({ kind: "view", key: "home" })
  const [draft, setDraft] = useState<Draft>({ slug: viewSlug("home"), title: "", published: false, bbcode: "" })
  const [slugTouched, setSlugTouched] = useState(false)
  const [width, setWidth] = useState<number>(1280)
  const [entityId, setEntityId] = useState("")

  const all = pages.data ?? []
  const custom = all.filter((page) => !page.viewKey)
  const viewPage = (key: SiteViewKey) => all.find((page) => page.viewKey === key)
  const selectedPage: SitePageDto | undefined =
    selection.kind === "view" ? viewPage(selection.key) : custom.find((page) => page.slug === selection.slug)
  const viewKey = selection.kind === "view" ? selection.key : null
  const viewName = (key: SiteViewKey) => t(`dashboard:sitePages.viewNames.${key}`)

  // Load the selected sheet into the draft whenever the selection or the saved pages change.
  const selectionKey = selection.kind === "view" ? `view:${selection.key}` : `page:${selection.slug ?? ""}`
  useEffect(() => {
    if (pages.isLoading) return
    if (selection.kind === "view") {
      setDraft({
        slug: selectedPage?.slug ?? viewSlug(selection.key),
        title: selectedPage?.title ?? viewName(selection.key),
        published: selectedPage?.published ?? false,
        bbcode: selectedPage?.bbcode ?? defaultSheet(scope, selection.key),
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
  }, [selectionKey, pages.isLoading, selectedPage?.updatedAt])

  const context = useSheetContext(scope, viewKey, lng, entityId)
  const messages = useMemo(() => bbxMessages(lng), [lng])
  const data = useMemo(
    () => (context.data ? { ...resolveLabels(context.data, messages), t: messages } : null),
    [context.data, messages],
  )
  const origin = context.data ? contextOrigin(context.data as { edition?: { href?: string } }) : null
  const components = useMemo(() => (bbx ? bbx.compile(SITE_COMPONENTS).components() : []), [bbx])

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
  const isDetail = viewKey && scope.kind === "edition" && BBX_EDITION_VIEWS[viewKey as keyof typeof BBX_EDITION_VIEWS]?.entity

  const status = (page: SitePageDto | undefined) =>
    !page ? (
      <Badge variant="outline">{t("dashboard:sitePages.statusDefault")}</Badge>
    ) : page.published ? (
      <Badge>{t("dashboard:common.published")}</Badge>
    ) : (
      <Badge variant="secondary">{t("dashboard:sitePages.draft")}</Badge>
    )

  // Without the published pages the editor would show defaults over someone's real work.
  if (pages.isError) {
    const forbidden = isApiError(pages.error) && pages.error.status === 403
    return (
      <EmptyState
        title={t(forbidden ? "dashboard:access.noAccessTitle" : "dashboard:sitePages.loadFailed")}
        description={forbidden ? t(scope.kind === "edition" ? "dashboard:access.noAccessBody" : "dashboard:sitePages.tournamentNoAccess") : undefined}
      >
        {forbidden ? null : (
          <Button variant="outline" onClick={() => void pages.refetch()}>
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
                onClick={() => {
                  setSelection({ kind: "view", key })
                  setEntityId("")
                }}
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

        <div className="site-pages-editor__panes">
          <FormField
            label={t("dashboard:sitePages.code")}
            description={t("dashboard:sitePages.remaining", { count: SITE_PAGE_BBCODE_MAX - draft.bbcode.length })}
          >
            <Textarea
              className="site-pages-editor__code"
              spellCheck={false}
              value={draft.bbcode}
              maxLength={SITE_PAGE_BBCODE_MAX}
              onChange={(e) => setDraft((d) => ({ ...d, bbcode: e.target.value }))}
            />
          </FormField>
          <div className="site-pages-editor__preview">
            <Toolbar>
              <Text muted className="site-pages-editor__preview-label">
                {t("dashboard:sitePages.preview")}
              </Text>
              {WIDTHS.map(({ value, label }) => (
                <Button
                  key={value}
                  size="sm"
                  variant={width === value ? "default" : "ghost"}
                  onClick={() => setWidth(value)}
                >
                  {t(label)}
                </Button>
              ))}
            </Toolbar>
            {isDetail ? (
              <FormField label={t("dashboard:sitePages.entityId")} description={t("dashboard:sitePages.entityIdHint")}>
                <Input value={entityId} inputMode="numeric" maxLength={18} onChange={(e) => setEntityId(e.target.value)} />
              </FormField>
            ) : null}
            {context.isError ? <Text muted>{t("dashboard:sitePages.contextFailed")}</Text> : null}
            <BbxPreview source={draft.bbcode} data={data} origin={origin} width={width} />
          </div>
        </div>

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

        <Collapsible>
          <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
            {t("dashboard:sitePages.reference")}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="site-pages-editor__reference">
              <section>
                <Heading level={4}>{t("dashboard:sitePages.components")}</Heading>
                <ul>
                  {components.map((component) => (
                    <li key={component.name}>
                      <code>
                        [{component.name}
                        {component.props.map((prop) => ` ${prop.name}${prop.required ? "" : "?"}`).join("")}]
                      </code>
                      {component.doc ? <small> — {component.doc}</small> : null}
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <Heading level={4}>{t("dashboard:sitePages.actions")}</Heading>
                <ul>
                  {BBX_SITE_ACTIONS.map((action) => (
                    <li key={action.name}>
                      <code>
                        [{action.type} action={action.name}]
                      </code>
                      <small> — {action.doc}</small>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <Heading level={4}>{t("dashboard:sitePages.context")}</Heading>
                <pre className="site-pages-editor__json">{context.data ? JSON.stringify(context.data, null, 2) : "…"}</pre>
              </section>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </section>
    </div>
  )
}
