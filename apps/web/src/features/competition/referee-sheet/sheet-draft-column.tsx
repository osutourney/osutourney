import { Button, Panel, Stack, Text, Toolbar, type DraftEditChange, type DraftTeams } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import { DraftBoard } from '@/features/competition/draft-board';
import { RefereeClockCopy } from '@/features/competition/referee-clock-copy';
import { EntitySelect } from '@/components/entity-select';
import { labelOf } from '@/components/resource-list';
import { type RollChoice, type DraftSide } from '@/features/competition/node-utils';
import { type PoolMap } from '@/features/competition/pool-maps';
import type { NodeDraft } from '@osutourney/rules/node-draft';
import type { RefereeRulesFacts } from '@osutourney/rules/referee-rules-facts';

export function SheetDraftColumn({
  teams,
  formatLabel,
  t,
  timerSec,
  draft,
  run,
  startDraft,
  chatPrompt,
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
  editDraft,
  mapWinners,
}: {
  teams: DraftTeams;
  formatLabel: string;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  timerSec: number;
  draft: NodeDraft | null;
  run: { isPending: boolean; mutate: (job: { action: "undo"; message?: string }) => void };
  startDraft: () => void;
  chatPrompt: string;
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
  pickMap: (map: PoolMap, side: DraftSide) => void;
  playWinner: (winner: DraftSide) => void;
  editDraft: (change: DraftEditChange) => Promise<unknown>;
  mapWinners: Map<number, "red" | "blue">;
}) {
  const clock = <RefereeClockCopy chooseSeconds={timerSec} />;
  const copyState = (
    <CopyActionButton text={chatPrompt} label={t("dashboard:referee.copyState")} title={t("dashboard:referee.copyState")} />
  );

  return (
    <div className="referee-sheet">
      <Panel>
        <Panel.Header>
          <Toolbar>
            <Text muted>{formatLabel}</Text>
            {copyState}
          </Toolbar>
        </Panel.Header>
        <Panel.Body>
          {!draft ? (
            <Stack spacing="tight">
              <EntitySelect
                value={poolId || null}
                onValueChange={(next) => setPoolOverride(next ?? "")}
                placeholder={t("dashboard:competitionFlow.rundown.pickPool")}
                options={poolRows.map((r) => ({ value: String(r.id), label: labelOf(r) }))}
              />
              {!poolId ? <Text muted>{t("dashboard:competitionFlow.rundown.noPool")}</Text> : null}
              <Toolbar>
                <Button size="sm" loading={run.isPending} onClick={startDraft}>
                  {t("dashboard:competitionFlow.rundown.start")}
                </Button>
              </Toolbar>
              {clock}
            </Stack>
          ) : (
            <DraftBoard
              draft={draft}
              maps={maps}
              poolId={poolId}
              poolLoading={poolLoading}
              poolRows={poolRows}
              onPoolChange={setPoolOverride}
              teams={teams}
              busy={run.isPending}
              locked={lobbyFinished}
              rollOutcome={facts.rollOutcome}
              slotColors={slotColors}
              timerSec={timerSec}
              onStartSide={(side) => void startSide(side)}
              onChoice={chooseAfterRoll}
              onUndo={() =>
                run.mutate({ action: "undo", message: t("dashboard:competitionFlow.rundown.undone") })
              }
              onPick={pickMap}
              onPlayWinner={playWinner}
              onEdit={editDraft}
              mapWinners={mapWinners}
              actions={clock}
            />
          )}
        </Panel.Body>
      </Panel>
    </div>
  );
}
