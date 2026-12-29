import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { mpMapBlock } from '@osutourney/contracts/referee-helpers';
import { Button, Panel, Stack, Text, Toolbar } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import { DraftBoard } from '@/features/competition/draft-board';
import { DraftMappoolStatus } from '@/features/competition/draft-mappool-status';
import { EntitySelect } from '@/components/entity-select';
import { labelOf } from '@/components/resource-list';
import { type DraftEntry, type RollChoice, type DraftSide } from '@/features/competition/node-utils';
import { type PoolMap } from '@/features/competition/pool-maps';
import type { DraftStep } from '@osutourney/contracts/node-draft';
import type { NodeDraft } from '@osutourney/contracts/node-draft';
import type { UseMutationResult } from '@tanstack/react-query';
import type { RefereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';

export function SheetDraftColumn({
  home,
  score,
  away,
  formatLabel,
  t,
  step,
  sideLabel,
  timerSec,
  draft,
  run,
  startDraft,
  chatPrompt,
  lastPick,
  beatmaps,
  slotOf,
  poolId,
  setPoolOverride,
  poolRows,
  maps,
  poolLoading,
  lobbyFinished,
  facts,
  slotColors,
  startSide,
  chooseAfterRoll,
  pickMap,
  playWinner,
  mapWinners,
  lng,
}: {
  home: string;
  score: { red: number; blue: number; };
  away: string;
  formatLabel: string;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  step: DraftStep | undefined;
  sideLabel: (s?: DraftSide | undefined) => string;
  timerSec: number;
  draft: NodeDraft | null;
  run: UseMutationResult<{ action: "ban" | "protect" | "pick" | "play" | "start" | "roll" | "choice" | "undo"; body?: unknown; message?: string | undefined; }, Error, { action: "ban" | "protect" | "pick" | "play" | "start" | "roll" | "choice" | "undo"; body?: unknown; message?: string | undefined; }, unknown>;
  startDraft: () => void;
  chatPrompt: string;
  lastPick: DraftEntry | undefined;
  beatmaps: Record<string, unknown>[];
  slotOf: (entry: DraftEntry) => string;
  poolId: string;
  setPoolOverride: React.Dispatch<React.SetStateAction<string>>;
  poolRows: Record<string, unknown>[];
  maps: PoolMap[];
  poolLoading: boolean;
  lobbyFinished: boolean;
  facts: RefereeRulesFacts;
  slotColors: Record<string, string>;
  startSide: (side: DraftSide) => Promise<void>;
  chooseAfterRoll: (choice: RollChoice) => void;
  pickMap: (map: PoolMap) => void;
  playWinner: (winner: DraftSide) => void;
  mapWinners: Map<number, "red" | "blue">;
  lng: "en" | "es";
}) {
  return (
    <div className="referee-sheet referee-sheet--draft">
    <div className="referee-sheet__col">
      <Panel>
        <Panel.Header>
          <Toolbar>
            <Text style={{ fontWeight: 700 }}>
              {home} {score.red} – {score.blue} {away}
            </Text>
            <Text muted>{formatLabel}</Text>
          </Toolbar>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="tight">
            <div className="referee-next-action">
              <Text className="referee-next-action__title">
                {t("dashboard:referee.nextAction")}
              </Text>
              {step ? (
                <Text>
                  {t("dashboard:referee.helperStep", {
                    step: t(`dashboard:competitionFlow.rundown.step.${step.type}`),
                    team: sideLabel(step.side),
                  })}
                </Text>
              ) : (
                <Text muted>{t("dashboard:competitionFlow.rundown.notStarted")}</Text>
              )}
              <Text className="referee-next-action__timer">
                {t("dashboard:referee.stepTimer", { seconds: timerSec })}
              </Text>
              <Toolbar>
                {!draft ? (
                  <Button size="sm" loading={run.isPending} onClick={startDraft}>
                    {t("dashboard:competitionFlow.rundown.start")}
                  </Button>
                ) : null}
                <CopyActionButton
                  text={chatPrompt}
                  label={t("dashboard:referee.copyState")}
                  title={t("dashboard:referee.copyState")}
                />
                {lastPick?.beatmap_id ? (
                  <CopyActionButton
                    text={mpMapBlock({
                      beatmapId: lastPick.beatmap_id,
                      slot: lastPick.slot,
                      timerSeconds: timerSec,
                      mode: gamemodeIndex(beatmaps[0]?.gamemode),
                    })}
                    label={t("dashboard:referee.actionLoad")}
                    title={t("dashboard:referee.nextMap", { slot: slotOf(lastPick) })}
                    variant="default"
                  />
                ) : null}
              </Toolbar>
            </div>

            {!draft ? (
              <Stack spacing="tight">
                <EntitySelect
                  value={poolId || null}
                  onValueChange={(next) => setPoolOverride(next ?? "")}
                  placeholder={t("dashboard:competitionFlow.rundown.pickPool")}
                  options={poolRows.map((r) => ({ value: String(r.id), label: labelOf(r) }))}
                />
                {!poolId ? (
                  <Text muted>{t("dashboard:competitionFlow.rundown.noPool")}</Text>
                ) : null}
              </Stack>
            ) : (
              <DraftBoard
                draft={draft}
                maps={maps}
                poolId={poolId}
                poolLoading={poolLoading}
                poolRows={poolRows}
                onPoolChange={setPoolOverride}
                redLabel={home}
                blueLabel={away}
                busy={run.isPending}
                locked={lobbyFinished}
                rollOutcome={facts.rollOutcome}
                slotColors={slotColors}
                onStartSide={(side) => void startSide(side)}
                onChoice={chooseAfterRoll}
                onUndo={() =>
                  run.mutate({
                    action: "undo",
                    message: t("dashboard:competitionFlow.rundown.undone"),
                  })
                }
                onPick={pickMap}
                onPlayWinner={playWinner}
                mapWinners={mapWinners}
              />
            )}
          </Stack>
        </Panel.Body>
      </Panel>
    </div>

    <div className="referee-sheet__col">
      <DraftMappoolStatus
        beatmaps={beatmaps}
        draft={draft}
        slotColors={slotColors}
        poolLoading={poolLoading}
        timerSec={timerSec}
        redLabel={home}
        blueLabel={away}
        lng={lng}
      />
    </div>
      </div>
  );
}
