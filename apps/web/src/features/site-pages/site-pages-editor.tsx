"use client"

import type { SitePageDto } from "@osutourney/contracts"
import { SITE_PAGE_BBCODE_MAX } from "@osutourney/contracts"
import { Button, Input, Stack, Switch, Text, Textarea, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { BBCodeView } from "./bbcode-view"
import {
  deleteSitePage,
  listSitePages,
  saveSitePage,
  sitePagesKey,
  type SitePagesScope,
} from "./site-pages-api"
import "./site-pages-editor.css"

type Draft = { slug: string; title: string; published: boolean; bbcode: string; isNew: boolean }

const EMPTY: Draft = { slug: "", title: "", published: false, bbcode: "", isNew: true }

const toDraft = (page: SitePageDto): Draft => ({
  slug: page.slug,
  title: page.title,
  published: page.published,
  bbcode: page.bbcode ?? "",
  isNew: false,
})

function slugFromTitle(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
}

/**
 * Minimal BBCode page manager: page list, a plain code field and a live preview.
 * Temporary by design — page authoring moves to the external BBCode editor.
 */
export function SitePagesEditor({ scope }: { scope: SitePagesScope }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const pages = useQuery({ queryKey: sitePagesKey(scope), queryFn: () => listSitePages(scope) })
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [slugTouched, setSlugTouched] = useState(false)

  // Only custom pages are editable here; view overrides belong to the external editor.
  const custom = (pages.data ?? []).filter((page) => !page.viewKey)

  useEffect(() => {
    if (draft.isNew && !draft.slug && !draft.bbcode && custom[0]) setDraft(toDraft(custom[0]))
  }, [custom, draft])

  const save = useMutation({
    mutationFn: () =>
      saveSitePage(scope, {
        viewKey: null,
        slug: draft.slug,
        title: draft.title.trim(),
        published: draft.published,
        bbcode: draft.bbcode,
        seoKeywords: [],
      }),
    onSuccess: (page) => {
      notify.success(t("dashboard:sitePages.saved"))
      setDraft(toDraft(page))
      void qc.invalidateQueries({ queryKey: sitePagesKey(scope) })
    },
    onError: (error) => notify.error(error),
  })

  const remove = useMutation({
    mutationFn: (slug: string) => deleteSitePage(scope, slug),
    onSuccess: () => {
      notify.success(t("dashboard:sitePages.deleted"))
      setDraft(EMPTY)
      setSlugTouched(false)
      void qc.invalidateQueries({ queryKey: sitePagesKey(scope) })
    },
    onError: (error) => notify.error(error),
  })

  async function confirmDelete() {
    const ok = await feedback.confirm({
      title: t("dashboard:sitePages.deleteTitle"),
      description: t("dashboard:sitePages.deleteBody"),
      destructive: true,
      confirmLabel: t("dashboard:common.delete"),
    })
    if (ok) remove.mutate(draft.slug)
  }

  const canSave = draft.title.trim().length > 0 && draft.slug.length > 0 && draft.bbcode.trim().length > 0

  return (
    <div className="site-pages-editor">
      <aside className="site-pages-editor__list">
        <Button
          variant="outline"
          onClick={() => {
            setDraft(EMPTY)
            setSlugTouched(false)
          }}
        >
          {t("dashboard:sitePages.newPage")}
        </Button>
        {custom.length === 0 && !pages.isLoading ? (
          <Text muted>{t("dashboard:sitePages.empty")}</Text>
        ) : null}
        <ul>
          {custom.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                className="site-pages-editor__item"
                data-active={!draft.isNew && draft.slug === page.slug}
                onClick={() => setDraft(toDraft(page))}
              >
                <span>{page.title}</span>
                <small>{page.published ? t("dashboard:common.published") : t("dashboard:sitePages.draft")}</small>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="site-pages-editor__form">
        <Stack spacing="tight">
          <FormField label={t("dashboard:sitePages.pageTitle")}>
            <Input
              value={draft.title}
              maxLength={128}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  title: e.target.value,
                  slug: d.isNew && !slugTouched ? slugFromTitle(e.target.value) : d.slug,
                }))
              }
            />
          </FormField>
          <FormField label={t("dashboard:sitePages.slug")} description={t("dashboard:sitePages.slugHint")}>
            <Input
              value={draft.slug}
              maxLength={64}
              disabled={!draft.isNew}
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
            <Text muted className="site-pages-editor__preview-label">
              {t("dashboard:sitePages.preview")}
            </Text>
            <BBCodeView source={draft.bbcode} />
          </div>
        </div>

        <Toolbar>
          <Button loading={save.isPending} disabled={!canSave} onClick={() => save.mutate()}>
            {t("dashboard:common.save")}
          </Button>
          {!draft.isNew ? (
            <Button variant="destructive" loading={remove.isPending} onClick={() => void confirmDelete()}>
              {t("dashboard:common.delete")}
            </Button>
          ) : null}
        </Toolbar>
      </section>
    </div>
  )
}
