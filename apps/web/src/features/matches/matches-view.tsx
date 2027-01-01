"use client"

import {
  Stack,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@osutourney/ui"
import { streamingSetupExportUrl } from "@/features/competition/api"
import { IconDownload } from "@tabler/icons-react"
import { RowMenu } from "@/components/list-row"
import { MatchMetaDialog } from "@/features/competition/match-meta-dialog"
import { MatchTeamsDialog } from "@/features/matches/match-teams-dialog"
import { CreateQualifierLobbyDialog } from "@/features/competition/create-qualifier-lobby-dialog"
import { GenerateQualifierLobbiesDialog } from "@/features/competition/generate-qualifier-lobbies-dialog"
import { EditionOpsNextBanner } from "@/features/ops-guide/edition-ops-guide"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { type Row } from "@/features/matches/match-rows"
import { MatchesListTab } from "@/features/matches/matches-list-tab"
import { MatchesStaffTab } from "@/features/matches/matches-staff-tab"
import type { MatchesPageModel } from "@/features/matches/use-matches-page"

export function MatchesView({ model }: { model: MatchesPageModel }) {
  const {
    t,
    edition_id,
    divisionRows,
    qc,
    filters,
    paging,
    searchParams,
    lobbyOpen,
    setLobbyOpen,
    generateOpen,
    setGenerateOpen,
    setQualifierRoundId,
    metaMatch,
    setMetaMatch,
    teamsMatch,
    setTeamsMatch,
    linksMatch,
    setLinksMatch,
    assignedToMe,
    setAssignedToMe,
    upcomingOnly,
    setUpcomingOnly,
    timezone,
    editionBase,
    lobbyBase,
    edition,
    staffByUserId,
    showDivision,
    roundName,
    roundSettings,
    qualifierRounds,
    activeQualifierId,
    myUserId,
    matches,
    matchPage,
    teamById,
    teamName,
    sideMark,
    lobbyForMatch,
    qualifierLobbiesQuery,
    qualifierPage,
    allMatches,
    groups,
    qualifierLobbies,
    menuFor,
    filterOptions,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:matches.title")}
      description={t("dashboard:matches.description")}
      actions={
        <RowMenu
          forceMenu
          label={t("dashboard:matches.streamingSetup")}
          icon={<IconDownload size={16} aria-hidden />}
          actions={divisionRows.map((division) => ({
            key: String(division.id),
            label: divisionRows.length > 1 ? division.name : t("dashboard:matches.streamingSetup"),
            href: streamingSetupExportUrl(edition_id, division.id),
          }))}
        />
      }
    >
      <Stack spacing="loose">
      <EditionOpsNextBanner
        editionId={edition_id}
        edition={(edition.data ?? null) as Row | null}
        editionBase={editionBase}
        stepIds={["qualLobbies", "qualAdvance"]}
      />
      <Tabs
        defaultValue={searchParams.get("generateQuals") === "1" ? "qualifiers" : "matches"}
        onValueChange={() => paging.setPage(1)}
      >
        <TabsList>
          <TabsTrigger value="matches">
            {t("dashboard:matches.tabMatches")} ({matchPage.meta.total})
          </TabsTrigger>
          <TabsTrigger value="qualifiers">
            {t("dashboard:matches.tabQualifiers")} ({qualifierPage.meta.total})
          </TabsTrigger>
        </TabsList>

        <MatchesListTab
          filters={filters}
          t={t}
          showDivision={showDivision}
          filterOptions={filterOptions}
          assignedToMe={assignedToMe}
          setAssignedToMe={setAssignedToMe}
          upcomingOnly={upcomingOnly}
          setUpcomingOnly={setUpcomingOnly}
          paging={paging}
          myUserId={myUserId}
          matches={matches}
          allMatches={allMatches}
          matchPage={matchPage}
          groups={groups}
          timezone={timezone}
          roundSettings={roundSettings}
          edition={edition}
          teamById={teamById}
          sideMark={sideMark}
          teamName={teamName}
          lobbyForMatch={lobbyForMatch}
          roundName={roundName}
          lobbyBase={lobbyBase}
          menuFor={menuFor}
          staffByUserId={staffByUserId}
          qc={qc}
          edition_id={edition_id}
        />

        <MatchesStaffTab
          t={t}
          qualifierRounds={qualifierRounds}
          activeQualifierId={activeQualifierId}
          setQualifierRoundId={setQualifierRoundId}
          setLobbyOpen={setLobbyOpen}
          setGenerateOpen={setGenerateOpen}
          qualifierLobbiesQuery={qualifierLobbiesQuery}
          qualifierLobbies={qualifierLobbies}
          lobbyBase={lobbyBase}
          roundName={roundName}
          timezone={timezone}
          qualifierPage={qualifierPage}
          paging={paging}
        />
      </Tabs>
      <CreateQualifierLobbyDialog
        editionId={edition_id}
        roundId={activeQualifierId || undefined}
        roundLabel={
          activeQualifierId && qualifierRounds.length > 1 ? roundName.get(activeQualifierId) : undefined
        }
        open={lobbyOpen}
        onOpenChange={setLobbyOpen}
      />
      <GenerateQualifierLobbiesDialog
        editionId={edition_id}
        roundId={activeQualifierId || undefined}
        roundLabel={
          activeQualifierId && qualifierRounds.length > 1 ? roundName.get(activeQualifierId) : undefined
        }
        open={generateOpen}
        onOpenChange={setGenerateOpen}
      />
      <MatchMetaDialog
        match={metaMatch}
        open={metaMatch != null}
        onOpenChange={(open) => {
          if (!open) setMetaMatch(null)
        }}
        onSaved={() => void qc.invalidateQueries({ queryKey: ["matches", edition_id] })}
      />
      <MatchMetaDialog
        linksOnly
        match={linksMatch}
        open={linksMatch != null}
        onOpenChange={(open) => {
          if (!open) setLinksMatch(null)
        }}
        onSaved={() => void qc.invalidateQueries({ queryKey: ["matches", edition_id] })}
      />
      <MatchTeamsDialog
        editionId={edition_id}
        match={teamsMatch}
        onOpenChange={(open) => {
          if (!open) setTeamsMatch(null)
        }}
        onSaved={() => {
          void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
          void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
          void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
        }}
      />
      </Stack>
    </EditionPageChrome>
  )
}
