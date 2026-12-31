"use client"

import {
  LoadingState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import { useState } from "react"
import { EditionIrcEditor } from "@/features/settings/edition-irc-editor"
import { LevelTag } from "@/components/level-tag"
import { SETTINGS_TAB_LEVEL } from "@/lib/feature-level"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { getEdition, getTournament } from "@/lib/dashboard-api"
import { useEditionAccess } from "@/hooks/use-edition-access"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { AdvancedTab } from "@/features/settings/advanced-tab"
import { ColorsTab } from "@/features/settings/colors-tab"
import { GeneralTab } from "@/features/settings/general-tab"
import { RosterTab } from "@/features/settings/roster-tab"
import { RulesTab } from "@/features/settings/rules-tab"
import { ScheduleTab } from "@/features/settings/schedule-tab"
import { canAny } from "@/lib/staff-access"

/** Edition settings: General, Schedule, Rules, Tiers and BWS, Colors, IRC and Advanced (one component per tab). */
export default function EditionSettingsPage() {
  const { t } = useSiteI18n()
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  useEditionRealtime(edition_id, ["dash-edition"], ["edition"])
  const { access } = useEditionAccess(edition_id)
  // Designers only reach the Colors tab; every other tab needs full management.
  const canManage = canAny(access, ["manageAll"])
  const [tab, setTab] = useState(useSearchParams().get("tab") ?? "general")

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id],
    queryFn: () => getTournament(tournament_id),
  })

  if (!edition.data || !tournament.data) {
    return edition.isLoading || tournament.isLoading ? <LoadingState /> : null
  }

  const activeTab = canManage ? tab : "colors"
  const isDraft = String(edition.data.status ?? "draft") === "draft"

  return (
    <EditionPageChrome title={t("nav.settings")} description={t("dashboard:edition.settingsDescription")}>
      <Tabs value={activeTab} onValueChange={(value) => setTab(String(value))}>
        <TabsList full>
          {canManage ? (
            <>
              <TabsTrigger value="general">{t("dashboard:settings.general")}</TabsTrigger>
              <TabsTrigger value="schedule">{t("dashboard:settings.schedule")}</TabsTrigger>
              <TabsTrigger value="rules">{t("dashboard:settings.rules")}</TabsTrigger>
              <TabsTrigger value="roster">{t("dashboard:settings.roster")}</TabsTrigger>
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

        {SETTINGS_TAB_LEVEL[activeTab] ? (
          <p className="settings-level">
            <LevelTag level={SETTINGS_TAB_LEVEL[activeTab]} />
            {activeTab === "roster" ? <LevelTag level="optional" /> : null}
            <Text muted>{t(`dashboard:level.${SETTINGS_TAB_LEVEL[activeTab]}Hint`)}</Text>
          </p>
        ) : null}

        <TabsContent value="general">
          <GeneralTab
            edition={edition.data}
            tournament={tournament.data}
            editionId={edition_id}
            tournamentId={tournament_id}
            backHref={`/${lng}/dashboard/${tournament_id}`}
          />
        </TabsContent>

        <TabsContent value="schedule">
          <ScheduleTab edition={edition.data} tournament={tournament.data} editionId={edition_id} />
        </TabsContent>

        <TabsContent value="rules">
          <RulesTab edition={edition.data} editionId={edition_id} />
        </TabsContent>

        <TabsContent value="roster">
          <RosterTab edition={edition.data} tournament={tournament.data} editionId={edition_id} />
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
