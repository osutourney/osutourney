"use client"

import {
  LoadingState,
  StepButton,
  Steps,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useState } from "react"
import { EditionIrcEditor } from "@/components/edition-irc-editor"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { getEdition, getTournament } from "@/features/dashboard/api"
import { useEditionAccess } from "@/features/dashboard/use-edition-access"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { AdvancedTab } from "@/features/settings/advanced-tab"
import { ColorsTab } from "@/features/settings/colors-tab"
import { GeneralTab } from "@/features/settings/general-tab"
import { RulesTab } from "@/features/settings/rules-tab"
import { ScheduleTab } from "@/features/settings/schedule-tab"
import { canAny } from "@/lib/staff-access"

/** Edition settings: General, Schedule, Rules, Colors, IRC and Advanced (one component per tab). */
export default function EditionSettingsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  useEditionRealtime(edition_id, ["dash-edition"], ["edition"])
  const { access } = useEditionAccess(edition_id)
  // Designers only reach the Colors tab; every other tab needs full management.
  const canManage = canAny(access, ["manageAll"])
  const [tab, setTab] = useState("general")

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id],
    queryFn: () => getTournament(tournament_id),
  })

  if (!edition.data || !tournament.data) {
    return edition.isLoading || tournament.isLoading ? <LoadingState /> : null
  }

  const isDraft = String(edition.data.status ?? "draft") === "draft"

  return (
    <EditionPageChrome title={t("nav.settings")} description={t("dashboard:edition.settingsDescription")}>
      <Tabs value={canManage ? tab : "colors"} onValueChange={(value) => setTab(String(value))}>
        {canManage ? (
          <Steps aria-label={t("nav.settings")} className="settings-page__steps">
            {(
              [
                { id: "general", label: t("dashboard:settings.general") },
                { id: "schedule", label: t("dashboard:settings.schedule") },
                { id: "rules", label: t("dashboard:settings.rules") },
                { id: "colors", label: t("dashboard:settings.colors") },
                { id: "irc", label: "IRC" },
                { id: "advanced", label: t("dashboard:settings.advanced") },
              ] as const
            ).map((step, index) => (
              <StepButton
                key={step.id}
                index={index}
                active={tab === step.id}
                label={step.label}
                onClick={() => setTab(step.id)}
              />
            ))}
          </Steps>
        ) : null}
        <TabsList full>
          {canManage ? (
            <>
              <TabsTrigger value="general">{t("dashboard:settings.general")}</TabsTrigger>
              <TabsTrigger value="schedule">{t("dashboard:settings.schedule")}</TabsTrigger>
              <TabsTrigger value="rules">{t("dashboard:settings.rules")}</TabsTrigger>
            </>
          ) : null}
          <TabsTrigger value="colors">{t("dashboard:settings.colors")}</TabsTrigger>
          {canManage ? (
            <>
              <TabsTrigger value="irc">IRC</TabsTrigger>
              <TabsTrigger value="advanced">{t("dashboard:settings.advanced")}</TabsTrigger>
            </>
          ) : null}
        </TabsList>

        <TabsContent value="general">
          <GeneralTab
            edition={edition.data}
            tournament={tournament.data}
            editionId={edition_id}
            tournamentId={tournament_id}
            backHref={`/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}`}
          />
        </TabsContent>

        <TabsContent value="schedule">
          <ScheduleTab edition={edition.data} tournament={tournament.data} editionId={edition_id} />
        </TabsContent>

        <TabsContent value="rules">
          <RulesTab edition={edition.data} editionId={edition_id} />
        </TabsContent>

        <TabsContent value="colors">
          <ColorsTab
            edition={edition.data}
            editionId={edition_id}
            isDraft={isDraft}
            tournament={tournament.data}
          />
        </TabsContent>

        <TabsContent value="irc">
          <EditionIrcEditor editionId={edition_id} />
        </TabsContent>

        <TabsContent value="advanced">
          <AdvancedTab
            edition={edition.data}
            tournament={tournament.data}
            editionId={edition_id}
            tournamentId={tournament_id}
          />
        </TabsContent>
      </Tabs>
    </EditionPageChrome>
  )
}
