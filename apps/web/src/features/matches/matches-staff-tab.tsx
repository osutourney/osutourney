import { Button, EmptyState, LoadingState, Stack, TabsContent, Text, Toolbar } from '@osutourney/ui';
import Link from 'next/link';
import { EntitySelect } from '@/components/entity-select';
import { ListPagination } from '@/components/list-pagination';
import { labelOf } from '@/components/resource-list';
import { StatusChip } from '@/components/status-chip';
import { lobbyMode } from '@/features/competition/node-utils';
import { EditionDateTime } from '@/components/edition-datetime';
import '@/features/site/portal-cards.css';
import { type Row, roundIdOf, scheduledOf } from './match-rows';
import type { UseQueryResult } from '@tanstack/react-query';
import type { PagedList } from '../../lib/paged-list';

export function MatchesStaffTab({
  t,
  qualifierRounds,
  activeQualifierId,
  setQualifierRoundId,
  setLobbyOpen,
  setGenerateOpen,
  qualifierLobbiesQuery,
  qualifierLobbies,
  lobbyBase,
  roundName,
  timezone,
  qualifierPage,
  paging,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  qualifierRounds: Row[];
  activeQualifierId: string;
  setQualifierRoundId: React.Dispatch<React.SetStateAction<string>>;
  setLobbyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setGenerateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  qualifierLobbiesQuery: UseQueryResult<unknown, Error>;
  qualifierLobbies: Row[];
  lobbyBase: string;
  roundName: Map<string, string>;
  timezone: string;
  qualifierPage: PagedList<Row>;
  paging: { page: number; limit: number; setPage: (nextPage: number) => void; setLimit: (nextLimit: number) => void; };
}) {
  return (
    <TabsContent value="qualifiers">
      <Stack spacing="loose">
        <Text muted>{t("dashboard:competitionFlow.qualifiersHint")}</Text>
        <Toolbar>
          {qualifierRounds.length > 1 ? (
            <EntitySelect
              size="sm"
              value={activeQualifierId || null}
              onValueChange={(next) => setQualifierRoundId(next ?? "")}
              options={qualifierRounds.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
              placeholder={t("dashboard:competitionFlow.selectQualifierRound")}
            />
          ) : null}
          <Button size="sm" onClick={() => setLobbyOpen(true)}>
            {t("dashboard:competitionFlow.addLobby")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!activeQualifierId}
            onClick={() => setGenerateOpen(true)}
          >
            {t("dashboard:competitionFlow.generateQualTitle")}
          </Button>
        </Toolbar>

        {qualifierLobbiesQuery.isLoading ? <LoadingState /> : null}
        {!qualifierLobbiesQuery.isLoading && qualifierLobbies.length === 0 ? (
          <EmptyState
            title={t("dashboard:competition.emptyLobbies")}
            description={t("dashboard:competitionFlow.noQualifierLobbies")}
          />
        ) : null}
        <div className="portal-lobby-grid">
          {qualifierLobbies.map((lobby) => {
            const round = roundIdOf(lobby)
            const href = `${lobbyBase}/${lobby.id}`
            const cover = String(lobby.coverUrl ?? lobby.cover_url ?? lobby.mapCover ?? "").trim()
            const mapLabel = String(lobby.mapName ?? lobby.map_name ?? lobby.currentMap ?? lobby.slot ?? "").trim()
            const roster = Array.isArray(lobby.roster)
              ? lobby.roster
              : Array.isArray(lobby.players)
                ? lobby.players
                : Array.isArray(lobby.participants)
                  ? lobby.participants
                  : []
            const names = roster
              .map((item) => {
                if (typeof item === "string") return item
                if (!item || typeof item !== "object") return ""
                const rec = item as Row
                return String(rec.username ?? rec.name ?? rec.osuUsername ?? "").trim()
              })
              .filter(Boolean)
            return (
              <article key={String(lobby.id)} className="portal-lobby-card match-staff-card">
                <header className="portal-lobby-card__head">
                  <div className="match-staff-card__title-block">
                    <Text style={{ fontWeight: 700 }}>{labelOf(lobby, "Lobby")}</Text>
                    <Text muted>
                      {round ? (roundName.get(round) ?? round) : "—"}
                      {" · "}
                      {lobbyMode(lobby) === "async"
                        ? t("dashboard:competitionFlow.modeAsync")
                        : t("dashboard:competitionFlow.modeSync")}
                      {" · "}
                      <EditionDateTime
                        value={scheduledOf(lobby)}
                        timezone={timezone}
                        options={{ timeStyle: "short" }}
                      />
                    </Text>
                  </div>
                  <StatusChip kind="lobby" status={String(lobby.status ?? "")} />
                </header>
                {cover ? (
                  <img className="portal-lobby-card__map" src={cover} alt="" loading="lazy" />
                ) : (
                  <div className="portal-lobby-card__map" aria-hidden />
                )}
                {mapLabel ? <Text>{mapLabel}</Text> : null}
                {names.length > 0 ? (
                  <div className="portal-lobby-card__roster">
                    {names.map((name) => (
                      <span key={name} className="portal-lobby-card__person">
                        {name}
                      </span>
                    ))}
                  </div>
                ) : null}
                <Button size="sm" render={<Link href={href} />}>
                  {t("dashboard:common.open")}
                </Button>
              </article>
            )
          })}
        </div>
        <ListPagination
          page={qualifierPage.meta.page}
          limit={qualifierPage.meta.limit}
          total={qualifierPage.meta.total}
          pages={qualifierPage.meta.pages}
          shown={qualifierLobbies.length}
          disabled={qualifierLobbiesQuery.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>
    </TabsContent>
  );
}
