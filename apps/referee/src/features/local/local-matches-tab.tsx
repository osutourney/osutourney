import { Button, EmptyState, IconButton, Panel, Stack, TabsContent, Text } from '@osutourney/ui';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import type { PendingRemove } from './local-hub-types';
import type { RefereeMessageKey } from "../../lib/i18n"

export function LocalMatchesTab({
  openTeam,
  t,
  bundle,
  openMember,
  setPendingRemove,
}: {
  openTeam: (team?: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; } | undefined) => void;
  t: (key: RefereeMessageKey) => string;
  bundle: { kind: "osutourney.referee.local"; version: 1; tournament: { id: string; name: string; createdAt: string; updatedAt: string; abbreviation?: string | undefined; }; edition: { id: string; name: string; createdAt: string; updatedAt: string; tournamentId: string; matchRules: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; }; }; teams: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; }[]; players: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; }[]; mappools: { id: string; name: string; beatmaps: { id: string; slot: string; tiebreaker?: boolean | undefined; length?: number | undefined; version?: string | undefined; osuBeatmapId?: string | number | undefined; beatmapSetId?: string | number | undefined; mod?: string | undefined; title?: string | undefined; artist?: string | undefined; mapper?: string | undefined; sr?: number | undefined; bpm?: number | undefined; cs?: number | undefined; ar?: number | undefined; od?: number | undefined; hp?: number | undefined; maxCombo?: number | undefined; coverUrl?: string | undefined; songUrl?: string | undefined; unbannable?: boolean | undefined; unprotectable?: boolean | undefined; }[]; }[]; matches: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }[]; lobbies: { id: string; name: string; status: "open" | "closed" | "forfeit"; matchId: string; teamIds: string[]; settings: Record<string, unknown>; mappoolId?: string | null | undefined; draft?: unknown; closedAt?: string | null | undefined; externalId?: string | null | undefined; redTeamId?: string | null | undefined; blueTeamId?: string | null | undefined; refereeUserId?: string | number | null | undefined; }[]; };
  openMember: (player?: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; } | undefined, teamId?: string | undefined) => void;
  setPendingRemove: React.Dispatch<React.SetStateAction<PendingRemove | null>>;
}) {
  return (
    <TabsContent value="teams">
      <Stack spacing="loose">
        <div className="ref-local-section__actions">
          <Button type="button" size="sm" onClick={() => openTeam()}>
            <IconPlus size={15} />
            <span>{t("localAddTeam")}</span>
          </Button>
        </div>
        {bundle.teams.length === 0 ? (
          <EmptyState title={t("localNoTeams")} />
        ) : (
          bundle.teams.map((team) => {
            const members = bundle.players.filter((p) => p.teamId === team.id)
            return (
              <Panel key={team.id} className="ref-local-team">
                <Panel.Header>
                  <div className="ref-local-row">
                    <div>
                      <Text style={{ fontWeight: 600 }}>{team.name}</Text>
                      <Text muted>
                        {t("localMembers")}: {members.length}
                      </Text>
                    </div>
                    <div className="ref-local-section__actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openMember(undefined, team.id)}
                      >
                        <IconPlus size={15} />
                        <span>{t("localAddMember")}</span>
                      </Button>
                      <IconButton
                        type="button"
                        variant="ghost"
                        aria-label={t("localEdit")}
                        title={t("localEdit")}
                        onClick={() => openTeam(team)}
                      >
                        <IconPencil size={16} />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        className="ref-local-remove"
                        aria-label={t("localRemove")}
                        title={t("localRemove")}
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          setPendingRemove({ kind: "team", teamId: team.id })
                        }}
                      >
                        <IconTrash size={16} />
                      </IconButton>
                    </div>
                  </div>
                </Panel.Header>
                <Panel.Body>
                  {members.length === 0 ? (
                    <Text muted>{t("localNoMembers")}</Text>
                  ) : (
                    <ul className="ref-local-team__roster">
                      {members.map((player) => (
                        <li key={player.id} className="ref-local-team__member">
                          <div className="ref-local-team__member-main">
                            <Text style={{ fontWeight: 600 }}>
                              {player.osuUsername ?? player.username}
                            </Text>
                            <Text muted className="ref-local-team__meta">
                              {[
                                player.osuId ? `osu #${player.osuId}` : null,
                                player.discordUsername
                                  ? `@${player.discordUsername}`
                                  : player.discordId
                                    ? `Discord ${player.discordId}`
                                    : null,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </Text>
                          </div>
                          <div className="ref-local-section__actions">
                            <IconButton
                              type="button"
                              variant="ghost"
                              aria-label={t("localEdit")}
                              title={t("localEdit")}
                              onClick={() => openMember(player)}
                            >
                              <IconPencil size={16} />
                            </IconButton>
                            <IconButton
                              type="button"
                              variant="ghost"
                              className="ref-local-remove"
                              aria-label={t("localRemove")}
                              title={t("localRemove")}
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                setPendingRemove({
                                  kind: "player",
                                  playerId: player.id,
                                })
                              }}
                            >
                              <IconTrash size={16} />
                            </IconButton>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel.Body>
              </Panel>
            )
          })
        )}
        {bundle.players.some((p) => !p.teamId) ? (
          <Panel className="ref-local-team ref-local-team--orphan">
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("localUnassignedMembers")}</Text>
            </Panel.Header>
            <Panel.Body>
              <ul className="ref-local-team__roster">
                {bundle.players
                  .filter((p) => !p.teamId)
                  .map((player) => (
                    <li key={player.id} className="ref-local-team__member">
                      <div className="ref-local-team__member-main">
                        <Text style={{ fontWeight: 600 }}>
                          {player.osuUsername ?? player.username}
                        </Text>
                      </div>
                      <div className="ref-local-section__actions">
                        <IconButton
                          type="button"
                          variant="ghost"
                          aria-label={t("localEdit")}
                          title={t("localEdit")}
                          onClick={() => openMember(player)}
                        >
                          <IconPencil size={16} />
                        </IconButton>
                        <IconButton
                          type="button"
                          variant="ghost"
                          className="ref-local-remove"
                          aria-label={t("localRemove")}
                          title={t("localRemove")}
                          onClick={() =>
                            setPendingRemove({
                              kind: "player",
                              playerId: player.id,
                            })
                          }
                        >
                          <IconTrash size={16} />
                        </IconButton>
                      </div>
                    </li>
                  ))}
              </ul>
            </Panel.Body>
          </Panel>
        ) : null}
      </Stack>
    </TabsContent>
  );
}
