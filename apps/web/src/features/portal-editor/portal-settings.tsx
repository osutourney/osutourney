"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Heading, LoadingState, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconLayoutDashboard } from "@tabler/icons-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { useNotify } from "@/components/notify/toast"
import { getEdition, getEditionPortal, patchEditionTheme } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { editionModules } from "@/lib/edition-portal-theme"
import { isSurfaceHidden } from "@/lib/hidden-surfaces"
import { PortalThemePanel } from "./portal-theme-panel"
import "./portal-editor.css"

type Bag = Record<string, unknown>

function asBag(value: unknown): Bag {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Bag : {}
}

export function PortalSettings() {
  const { lng, edition_id, tournament_id, guild_id } = useParams<{
    lng: string
    edition_id: string
    tournament_id: string
    guild_id: string
  }>()
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Bag | null>(null)

  const editionQuery = useQuery({
    queryKey: ["edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const portalQuery = useQuery({
    queryKey: ["edition-portal", edition_id],
    queryFn: () => getEditionPortal(edition_id),
  })

  const save = useMutation({
    mutationFn: (theme: Bag) => patchEditionTheme(edition_id, theme),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["edition-portal", edition_id] }),
        queryClient.invalidateQueries({ queryKey: ["edition", edition_id] }),
      ])
      setDraft(null)
      notify.success(t("dashboard:customize.saved"))
    },
    onError: () => notify.error(t("dashboard:customize.saveFailed")),
  })

  const portal = useMemo(() => {
    const base = asBag(portalQuery.data)
    return draft ? { ...base, theme: draft } : base
  }, [portalQuery.data, draft])
  const theme = portal.theme as Bag | undefined
  const edition = asBag(editionQuery.data)
  const modules = editionModules({ ...edition, portal })
  const editorHref = `/${lng ?? "es"}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/portal/editor`

  if (editionQuery.isLoading || portalQuery.isLoading) return <LoadingState />

  return (
    <EditionPageChrome title={t("dashboard:customize.title")}>
      <Stack spacing="loose">
        <div className="portal-settings__header">
          <div>
            <Heading level={2}>{t("dashboard:customize.title")}</Heading>
            <Text muted>{t("dashboard:customize.subtitle")}</Text>
          </div>
          <Toolbar>
            {isSurfaceHidden("portalEditor") ? null : (
              <Button variant="outline" render={<Link href={editorHref} />}>
                <IconLayoutDashboard size={16} aria-hidden />
                {t("dashboard:customize.openEditor")}
              </Button>
            )}
            <Button
              disabled={!draft}
              loading={save.isPending}
              onClick={() => draft && save.mutate(draft)}
            >
              {save.isPending ? t("common:saving") : t("common:save")}
            </Button>
          </Toolbar>
        </div>

        <section className="portal-settings__panel">
          <PortalThemePanel
            theme={theme}
            modules={modules}
            modulesEditable={false}
            onThemeChange={(next) => setDraft(next ?? {})}
            t={t}
          />
          <Text muted>{t("dashboard:customize.modulesManagedInSettings")}</Text>
        </section>
      </Stack>
    </EditionPageChrome>
  )
}
