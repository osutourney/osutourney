"use client"

import { BBX_SITE_ACTION_NAMES } from '@osutourney/contracts/bbx-actions';
import { type SiteViewKey } from '@osutourney/contracts/site-pages';
import { type SiteTemplateKey } from '@osutourney/contracts/site-templates';
import {
  Badge,
  Button,
  EmptyState,
  LoadingState,
  Text,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { StatusChip } from "@/components/status-chip"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SheetPicker } from "@/features/site-pages/sheet-picker"
import { SheetWorkbench } from "@/features/site-pages/sheet-workbench"
import type { SitePagesScope } from "@/features/site-pages/site-pages-api"
import { loadBbxlang } from "@/features/site-pages/use-bbxlang"
import { siteTemplateQueryKey, useSiteTemplate } from "@/features/site-pages/use-site-template"
import { useUnsavedGuard } from "@/features/site-pages/use-unsaved-guard"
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
  const [edition, setEdition] = useState<{ id: string; label: string } | null>(null)
  const [tournament, setTournament] = useState<{ id: string; label: string } | null>(null)

  const templates = useQuery({ queryKey: QUERY_KEY, queryFn: listSiteTemplates })
  const selected = useSiteTemplate(key)
  const isTournament = key === "tournament:home"

  const saved = selected.data?.source ?? ""
  const code = drafts[key] ?? saved
  const dirty = drafts[key] !== undefined && drafts[key] !== saved
  const target = isTournament ? tournament : edition
  const scope: SitePagesScope | null = target ? { kind: isTournament ? "tournament" : "edition", id: target.id } : null

  useUnsavedGuard(Object.entries(drafts).some(([name, text]) => (name === key ? dirty : text !== undefined)))

  const nameOf = (name: SiteTemplateKey) => {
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
        .lint(code, { actions: BBX_SITE_ACTION_NAMES })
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

  const templateStatus = (row: { key: SiteTemplateKey; edited?: boolean }) => {
    if (drafts[row.key] !== undefined) {
      return <StatusChip status="pending" label={t("dashboard:ops.siteTemplates.unsaved")} />
    }
    return row.edited ? <Badge>{t("dashboard:ops.siteTemplates.edited")}</Badge> : null
  }

  const failed = templates.isError || selected.isError
  const edited = templates.data?.find((row) => row.key === key)?.edited

  const body = () => {
    if (failed) {
      return (
        <EmptyState title={t("dashboard:ops.listLoadFailed")}>
          <Button
            variant="outline"
            onClick={() => {
              void templates.refetch()
              void selected.refetch()
            }}
          >
            {t("status.tryAgain")}
          </Button>
        </EmptyState>
      )
    }
    if (selected.isLoading) return <LoadingState />
    return (
      <SheetWorkbench
        code={code}
        onCode={(source) => setDrafts((all) => ({ ...all, [key]: source }))}
        scope={scope}
        view={isTournament ? "home" : (key.slice("edition:".length) as SiteViewKey)}
        docKey={key}
        title={nameOf(key)}
        onSave={dirty && code.trim() && !save.isPending ? () => void confirmSave() : undefined}
        picker={
          <SheetPicker
            current={nameOf(key)}
            active={key}
            groups={[
              {
                items: (templates.data ?? []).map((row) => ({
                  key: row.key,
                  label: nameOf(row.key),
                  status: templateStatus(row),
                  onSelect: () => setKey(row.key),
                })),
              },
            ]}
          />
        }
        actions={
          <>
            {dirty ? (
              <>
                <Button size="sm" loading={save.isPending} disabled={!code.trim()} onClick={() => void confirmSave()}>
                  {t("dashboard:common.save")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => dropDraft(key)}>
                  {t("dashboard:ops.siteTemplates.discard")}
                </Button>
              </>
            ) : null}
            {edited ? (
              <Button size="sm" variant="destructive" loading={restore.isPending} onClick={() => void confirmRestore()}>
                {t("dashboard:ops.siteTemplates.restore")}
              </Button>
            ) : null}
          </>
        }
        header={
          <>
            <Text muted>{t("dashboard:ops.siteTemplates.viewHint")}</Text>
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
          </>
        }
      />
    )
  }

  return (
    <OpsPageChrome
      title={t("dashboard:ops.siteTemplates.title")}
      crumb={t("dashboard:ops.siteTemplates.title")}
      description={t("dashboard:ops.siteTemplates.description")}
    >
      {body()}
    </OpsPageChrome>
  )
}
