import { mpCommands, mpLinkFor, mpSetupBlock } from '@osutourney/contracts/referee-helpers';
import { Button, Input, Panel, Stack, Text, Toolbar } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import { CopyBlock } from '@/components/copy-block';
import { EntitySelect } from '@/components/entity-select';
import { FormField } from '@/components/form-field';
import { RefereeCollapse } from '@/components/referee-collapse';
import { ParticipantSide } from './participant-side';
import { osuNameOf } from './sheet-model';
import type { UseMutationResult } from '@tanstack/react-query';
import type { RefereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';

export function SheetSetupColumn({
  t,
  isQualifier,
  stageLabel,
  qualifierTeams,
  home,
  away,
  whenLabel,
  mpIdDraft,
  setMpIdDraft,
  saveMp,
  mpIdRaw,
  addTeamId,
  setAddTeamId,
  addTeamOptions,
  lobbyFinished,
  addTeamMut,
  inviteBlock,
  removeTeamMut,
  redRoster,
  homeCaptainId,
  redPlayers,
  blueRoster,
  awayCaptainId,
  bluePlayers,
  setupOpen,
  setSetupOpen,
  name,
  setCmd,
  lobbySize,
  facts,
  referees,
  allPlayers,
  streamers,
  addrefBlock,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  isQualifier: boolean;
  stageLabel: string;
  qualifierTeams: { id: string; label: string; rows: Record<string, unknown>[]; captainUserId: string; }[];
  home: string;
  away: string;
  whenLabel: React.JSX.Element | null;
  mpIdDraft: string;
  setMpIdDraft: React.Dispatch<React.SetStateAction<string>>;
  saveMp: UseMutationResult<unknown, Error, void, unknown>;
  mpIdRaw: string;
  addTeamId: string;
  setAddTeamId: React.Dispatch<React.SetStateAction<string>>;
  addTeamOptions: { value: string; label: string; disabled: boolean; }[];
  lobbyFinished: boolean;
  addTeamMut: UseMutationResult<unknown, Error, string, unknown>;
  inviteBlock: (names: string[]) => string;
  removeTeamMut: UseMutationResult<unknown, Error, string, unknown>;
  redRoster: Record<string, unknown>[];
  homeCaptainId: string;
  redPlayers: string[];
  blueRoster: Record<string, unknown>[];
  awayCaptainId: string;
  bluePlayers: string[];
  setupOpen: boolean;
  setSetupOpen: React.Dispatch<React.SetStateAction<boolean>>;
  name: string;
  setCmd: string;
  lobbySize: number;
  facts: RefereeRulesFacts;
  referees: string[];
  allPlayers: string[];
  streamers: string[];
  addrefBlock: (names: string[]) => string;
}) {
  return (
    <div className="referee-sheet referee-sheet--setup">
      <div className="referee-sheet__col">
        <Panel>
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.detailsTitle")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="tight">
              <Text>
                {isQualifier
                  ? `${stageLabel || t("dashboard:lobby.teamsTitle")} · ${qualifierTeams.length}`
                  : `${home} vs ${away}`}
              </Text>
              {whenLabel ? <Text muted>{whenLabel}</Text> : null}
              <FormField
                label={t("dashboard:referee.mpLink")}
                description={t("dashboard:referee.mpLinkHint")}
              >
                <div className="referee-sheet__mp-row">
                  <Input
                    value={mpIdDraft}
                    onChange={(e) => setMpIdDraft(e.target.value)}
                    placeholder="https://osu.ppy.sh/community/matches/…"
                  />
                  <Button size="sm" loading={saveMp.isPending} onClick={() => saveMp.mutate()}>
                    {t("dashboard:common.save")}
                  </Button>
                </div>
              </FormField>
              {mpIdRaw ? (
                <CopyActionButton
                  text={mpLinkFor(mpIdRaw)}
                  label={t("dashboard:referee.mpLink")}
                  title={t("dashboard:referee.mpLink")}
                />
              ) : null}
            </Stack>
          </Panel.Body>
        </Panel>

        <Panel>
          <Panel.Header>
            <Toolbar>
              <Text style={{ fontWeight: 600 }}>
                {isQualifier
                  ? t("dashboard:lobby.teamsTitle")
                  : t("dashboard:matches.participants")}
              </Text>
            </Toolbar>
          </Panel.Header>
          <Panel.Body>
            {isQualifier ? (
              <Stack spacing="tight">
                <Text muted>{t("dashboard:lobby.qualifierTeamsHint")}</Text>
                <Toolbar className="referee-sheet__add-team">
                  <EntitySelect
                    size="sm"
                    value={addTeamId || null}
                    onValueChange={(next) => setAddTeamId(next ?? "")}
                    options={addTeamOptions}
                    placeholder={t("dashboard:lobby.addTeamPlaceholder")}
                    disabled={lobbyFinished || addTeamMut.isPending}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!addTeamId || lobbyFinished}
                    loading={addTeamMut.isPending}
                    onClick={() => addTeamMut.mutate(addTeamId)}
                  >
                    {t("dashboard:lobby.addTeam")}
                  </Button>
                </Toolbar>
                {qualifierTeams.length === 0 ? (
                  <Text muted>{t("dashboard:lobby.noTeams")}</Text>
                ) : (
                  <div className="referee-sheet__participants-body referee-sheet__participants-body--multi">
                    {qualifierTeams.map((team) => (
                      <ParticipantSide
                        key={team.id}
                        teamLabel={team.label}
                        sideLabel={
                          team.rows.length
                            ? String(team.rows.length)
                            : ""
                        }
                        rows={team.rows}
                        captainUserId={team.captainUserId}
                        inviteTeamText={
                          team.rows.map(osuNameOf).filter(Boolean).length
                            ? inviteBlock(team.rows.map(osuNameOf).filter(Boolean))
                            : ""
                        }
                        onRemove={
                          lobbyFinished
                            ? undefined
                            : () => removeTeamMut.mutate(team.id)
                        }
                        removing={removeTeamMut.isPending && removeTeamMut.variables === team.id}
                      />
                    ))}
                  </div>
                )}
              </Stack>
            ) : (
              <div className="referee-sheet__participants-body">
                <ParticipantSide
                  teamLabel={home}
                  sideLabel={t("dashboard:competitionFlow.sideRed")}
                  rows={redRoster}
                  captainUserId={homeCaptainId}
                  inviteTeamText={redPlayers.length ? inviteBlock(redPlayers) : ""}
                />
                <ParticipantSide
                  teamLabel={away}
                  sideLabel={t("dashboard:competitionFlow.sideBlue")}
                  rows={blueRoster}
                  captainUserId={awayCaptainId}
                  inviteTeamText={bluePlayers.length ? inviteBlock(bluePlayers) : ""}
                />
              </div>
            )}
          </Panel.Body>
        </Panel>
      </div>

      <div className="referee-sheet__col">
        <RefereeCollapse
          title={t("dashboard:referee.setupTitle")}
          hint={t("dashboard:referee.setupHint")}
          open={setupOpen}
          onOpenChange={setSetupOpen}
        >
          <div className="referee-sheet__prep-grid">
            <CopyBlock
              editable
              title={t("dashboard:referee.setupMake")}
              hint={t("dashboard:referee.setupMakeHint")}
              text={mpCommands.make(name)}
            />
            <CopyBlock
              editable
              title={t("dashboard:referee.setupSet")}
              hint={t("dashboard:referee.setupSetHint")}
              text={setCmd}
            />
            <CopyBlock
              editable
              title={t("dashboard:referee.setupFull")}
              hint={t("dashboard:referee.setupHint")}
              text={mpSetupBlock({
                lobbyName: name,
                settings: {
                  size: lobbySize,
                  teamMode: facts.teamModeCode,
                  scoreMode: facts.scoreModeCode,
                },
                referees,
                players: allPlayers,
              })}
            />
            {streamers.length ? (
              <CopyBlock
                editable
                title={t("dashboard:referee.inviteStreamer")}
                hint={t("dashboard:referee.addrefStreamerHint")}
                text={addrefBlock(streamers)}
              />
            ) : (
              <CopyBlock
                editable
                title={t("dashboard:referee.inviteStreamer")}
                hint={t("dashboard:referee.inviteStreamerEmpty")}
                text={mpCommands.addref("streamer")}
              />
            )}
          </div>
        </RefereeCollapse>
      </div>
    </div>
  );
}
