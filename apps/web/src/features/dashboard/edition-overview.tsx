"use client"

import { Badge, Button, PageHeader, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconChecklist, IconLicense, IconLockAccess, IconSettings } from "@tabler/icons-react"
import Link from "next/link"
import { useEditionAccess } from "@/hooks/use-edition-access"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { OPS_STEP_IDS } from "@/features/ops-guide/ops-readiness"
import { OPEN_SETUP_EVENT } from "@/features/setup-wizard/open-setup-event"
import { visibleEditionSurfaces } from "@/lib/dashboard-surfaces"
import { editionPhase } from "@/lib/edition-status"
import { deskSurfaces, STAFF_DESKS } from "@/lib/role-desks"
import "./edition-overview.css"

/** The host's page of an edition: where it stands, what comes next and every desk. */
export function EditionOverview({
  lng,
  tournamentId,
  editionId,
}: {
  lng: string
  tournamentId: string
  editionId: string
}) {
  const { t } = useSiteI18n(lng)
  const { access } = useEditionAccess(editionId)
  const { edition, modules } = useEditionModules(editionId, tournamentId)
  const visible = visibleEditionSurfaces(access, modules)
  const tournamentHref = `/${lng}/dashboard/${tournamentId}`
  const base = `${tournamentHref}/${editionId}`
  const status = String(edition?.status ?? "draft")

  return (
    <Stack spacing="loose" className="edition-overview">
      <PageHeader
        title={String(edition?.name ?? "")}
        description={t("dashboard:overview.description")}
        actions={<Badge variant="secondary">{t(`dashboard:editionPhase.${editionPhase(status)}`)}</Badge>}
      />

      <Panel>
        <Panel.Header>
          <Text className="edition-overview__kicker">{t("dashboard:overview.next")}</Text>
        </Panel.Header>
        <Panel.Body>
          {status === "draft" ? (
            <Toolbar>
              <Text>{t("dashboard:overview.finishSetup")}</Text>
              <Button onClick={() => window.dispatchEvent(new Event(OPEN_SETUP_EVENT))}>
                <IconChecklist aria-hidden />
                {t("dashboard:setupWizard.open")}
              </Button>
            </Toolbar>
          ) : (
            <EditionOpsNextBanner
              editionId={editionId}
              edition={edition}
              editionBase={base}
              stepIds={OPS_STEP_IDS}
              fallback={<Text muted>{t("dashboard:overview.upToDate")}</Text>}
            />
          )}
        </Panel.Body>
      </Panel>

      <ul className="edition-overview__desks">
        {STAFF_DESKS.map((desk) => {
          const first = deskSurfaces(desk, visible)[0]
          if (!first) return null
          return (
            <li key={desk}>
              <Link href={`${base}/${first.segment}`} className="edition-overview__desk">
                <strong>{t(`dashboard:roleDesk.${desk}`)}</strong>
                <span>{t(`dashboard:overview.desk.${desk}`)}</span>
              </Link>
            </li>
          )
        })}
      </ul>

      <Toolbar>
        <Button variant="outline" render={<Link href={`${tournamentHref}/license`} />}>
          <IconLicense aria-hidden />
          {t("dashboard:nav.license")}
        </Button>
        <Button variant="outline" render={<Link href={`${base}/audit`} />}>
          <IconLockAccess aria-hidden />
          {t("dashboard:nav.audit")}
        </Button>
        <Button variant="outline" render={<Link href={`${base}/settings?tab=advanced`} />}>
          <IconSettings aria-hidden />
          {t("dashboard:overview.advanced")}
        </Button>
      </Toolbar>
    </Stack>
  )
}
