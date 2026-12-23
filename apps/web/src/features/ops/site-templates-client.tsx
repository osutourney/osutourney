"use client"

import {
  BBX_SITE_ACTION_NAMES,
  SITE_COMPONENTS_LIBRARY,
  SITE_TEMPLATE_LIBRARY,
  editionViewKeySchema,
  type SiteTemplateKey,
  type SiteViewKey,
} from "@osutourney/contracts"
import {
  Badge,
  Button,
  EmptyState,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { CatalogSearch } from "@/components/catalog-search"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { loadBbxlang } from "@/features/site-pages/bbx-preview"
import { SheetWorkbench } from "@/features/site-pages/sheet-workbench"
import type { SitePagesScope } from "@/features/site-pages/site-pages-api"
import { siteTemplateQueryKey, useSiteTemplate } from "@/features/site-pages/use-site-template"
import { listSiteTemplates, restoreSiteTemplate, saveSiteTemplate } from "./api"

const QUERY_KEY = ["ops-site-templates"]

/** `/ops/site-templates`: the shared sheets every tournament without its own shows. */
export function SiteTemplatesClient() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [key, setKey] = useState<SiteTemplateKey>("edition:home")
  /** Unsaved text per template, so changing the selection loses nothing. */
  const [drafts, setDrafts] = useState<Partial<Record<SiteTemplateKey, string>>>({})
  const [libraryView, setLibraryView] = useState<SiteViewKey>("home")
  const [edition, setEdition] = useState<{ id: string; label: string } | null>(null)
  const [tournament, setTournament] = useState<{ id: string; label: string } | null>(null)

  const templates = useQuery({ queryKey: QUERY_KEY, queryFn: listSiteTemplates })
  const selected = useSiteTemplate(key)
  const library = useSiteTemplate(SITE_TEMPLATE_LIBRARY)
  const isLibrary = key === SITE_TEMPLATE_LIBRARY
  const isTournament = key === "tournament:home"
  const through = useSiteTemplate(isLibrary ? (`edition:${libraryView}` as SiteTemplateKey) : null)

  const saved = selected.data?.source ?? ""
  const code = drafts[key] ?? saved
  const dirty = drafts[key] !== undefined && drafts[key] !== saved
  const components = drafts[SITE_TEMPLATE_LIBRARY] ?? library.data?.source ?? ""
  const preview = { source: isLibrary ? (through.data?.source ?? "") : code, components: isLibrary ? code : components }
  const target = isTournament ? tournament : edition
  const scope: SitePagesScope | null = target ? { kind: isTournament ? "tournament" : "edition", id: target.id } : null

  const nameOf = (name: SiteTemplateKey) => {
    if (name === SITE_TEMPLATE_LIBRARY) return t("dashboard:ops.siteTemplates.library")
    if (name === "tournament:home") return t("dashboard:ops.siteTemplates.tournamentHome")
    return t(`dashboard:sitePages.viewNames.${name.slice("edition:".length)}`)
  }

  const dropDraft = (name: SiteTemplateKey) =>
    setDrafts((all) => {
      const rest = { ...all }
      delete rest[name]
      return rest
    })

  const settle = (name: SiteTemplateKey, source: string) => {
    dropDraft(name)
    qc.setQueryData(siteTemplateQueryKey(name), (old: object | undefined) => ({ ...old, key: name, source }))
    void qc.invalidateQueries({ queryKey: siteTemplateQueryKey(name) })
    void qc.invalidateQueries({ queryKey: QUERY_KEY })
  }
  const save = useMutation({
    mutationFn: (input: { key: SiteTemplateKey; source: string }) => saveSiteTemplate(input.key, input.source),
    onSuccess: (row) => {
      notify.success(t("dashboard:ops.siteTemplates.saved"))
      settle(row.key, row.source)
    },
    onError: (error) => notify.error(error),
  })
  const restore = useMutation({
    mutationFn: (name: SiteTemplateKey) => restoreSiteTemplate(name),
    onSuccess: (row) => {
      notify.success(t("dashboard:ops.siteTemplates.restored"))
      settle(row.key, row.source)
    },
    onError: (error) => notify.error(error),
  })

  /** A broken shared sheet breaks every tournament: errors need a second yes. */
  async function confirmSave() {
    try {
      const bbx = await loadBbxlang()
      const errors = bbx
        .lint(preview.source, {
          actions: BBX_SITE_ACTION_NAMES,
          components: { [SITE_COMPONENTS_LIBRARY]: preview.components },
        })
        .filter((item) => item.severity === "error").length
      if (errors > 0) {
        const ok = await feedback.confirm({
          title: t("dashboard:ops.siteTemplates.errorsTitle"),
          description: t("dashboard:ops.siteTemplates.errorsBody", { count: errors }),
          confirmLabel: t("dashboard:ops.siteTemplates.saveAnyway"),
          destructive: true,
        })
        if (!ok) return
      }
      save.mutate({ key, source: code })
    } catch (error) {
      notify.error(error)
    }
  }

  async function confirmRestore() {
    const ok = await feedback.confirm({
      title: t("dashboard:ops.siteTemplates.restoreTitle"),
      description: t("dashboard:ops.siteTemplates.restoreBody"),
      confirmLabel: t("dashboard:ops.siteTemplates.restore"),
      destructive: true,
    })
    if (ok) restore.mutate(key)
  }

  const failed = templates.isError || selected.isError || library.isError
  const edited = templates.data?.find((row) => row.key === key)?.edited

  return (
    <OpsPageChrome
      title={t("dashboard:ops.siteTemplates.title")}
      crumb={t("dashboard:ops.siteTemplates.title")}
      description={t("dashboard:ops.siteTemplates.description")}
    >
      {failed ? (
        <EmptyState title={t("dashboard:ops.listLoadFailed")}>
          <Button
            variant="outline"
            onClick={() => {
              void templates.refetch()
              void selected.refetch()
              void library.refetch()
            }}
          >
            {t("status.tryAgain")}
          </Button>
        </EmptyState>
      ) : (
        <div className="site-pages-editor">
          <aside className="site-pages-editor__list">
            <ul>
              {(templates.data ?? []).map((row) => (
                <li key={row.key}>
                  <button
                    type="button"
                    className="site-pages-editor__item"
                    data-active={row.key === key}
                    onClick={() => setKey(row.key)}
                  >
                    <span>{nameOf(row.key)}</span>
                    {drafts[row.key] !== undefined ? (
                      <Badge variant="secondary">{t("dashboard:ops.siteTemplates.unsaved")}</Badge>
                    ) : row.edited ? (
                      <Badge>{t("dashboard:ops.siteTemplates.edited")}</Badge>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          <section className="site-pages-editor__form">
            <Stack spacing="tight">
              <Heading level={4}>{nameOf(key)}</Heading>
              <Text muted>
                {t(isLibrary ? "dashboard:ops.siteTemplates.libraryHint" : "dashboard:ops.siteTemplates.viewHint")}
              </Text>
            </Stack>
            <FormField label={t("dashboard:ops.siteTemplates.previewWith")}>
              <CatalogSearch
                key={isTournament ? "tournaments" : "editions"}
                resource={isTournament ? "tournaments" : "editions"}
                valueLabel={target?.label}
                placeholder={t("dashboard:ops.siteTemplates.previewPlaceholder")}
                onSelect={(item) => {
                  const next = { id: String(item.id), label: String(item.label ?? item.name ?? item.id) }
                  if (isTournament) setTournament(next)
                  else setEdition(next)
                }}
              />
            </FormField>
            {isLibrary ? (
              <FormField label={t("dashboard:ops.siteTemplates.previewView")}>
                <Select value={libraryView} onValueChange={(value) => value && setLibraryView(value)}>
                  <SelectTrigger>
                    <SelectValue>{t(`dashboard:sitePages.viewNames.${libraryView}`)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {editionViewKeySchema.options.map((view) => (
                      <SelectItem key={view} value={view}>
                        {t(`dashboard:sitePages.viewNames.${view}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : null}
            <SheetWorkbench
              code={code}
              onCode={(source) => setDrafts((all) => ({ ...all, [key]: source }))}
              preview={preview}
              scope={scope}
              view={isLibrary ? libraryView : isTournament ? "home" : (key.slice("edition:".length) as SiteViewKey)}
            />
            <Toolbar>
              <Button
                loading={save.isPending}
                disabled={!dirty || !code.trim() || !library.data || (isLibrary && !through.data)}
                onClick={() => void confirmSave()}
              >
                {t("dashboard:common.save")}
              </Button>
              {dirty ? (
                <Button variant="outline" onClick={() => dropDraft(key)}>
                  {t("dashboard:ops.siteTemplates.discard")}
                </Button>
              ) : null}
              {edited ? (
                <Button variant="destructive" loading={restore.isPending} onClick={() => void confirmRestore()}>
                  {t("dashboard:ops.siteTemplates.restore")}
                </Button>
              ) : null}
            </Toolbar>
          </section>
        </div>
      )}
    </OpsPageChrome>
  )
}
