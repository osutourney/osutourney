import { Button, Panel, Stack, Text, Toolbar } from '@osutourney/ui';
import type { UseMutationResult } from '@tanstack/react-query';

export function SheetResultPanel({
  t,
  closeAdvance,
  lobbyFinished,
  showWbd,
  homeId,
  awayId,
  wbd,
  home,
  away,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  closeAdvance: UseMutationResult<{ waitingForWinner?: boolean | undefined; }, Error, void, unknown>;
  lobbyFinished: boolean;
  showWbd: boolean;
  homeId: string;
  awayId: string;
  wbd: (winner: "home" | "away") => Promise<void>;
  home: string;
  away: string;
}) {
  return (
    <div className="referee-sheet">
      <Panel>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.flow.finish")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="tight">
            <Toolbar>
              <Button
                size="sm"
                variant="default"
                loading={closeAdvance.isPending}
                disabled={lobbyFinished}
                onClick={() => closeAdvance.mutate()}
              >
                {t("dashboard:lobby.closeAndAdvance")}
              </Button>
            </Toolbar>
            {showWbd ? (
              <Stack spacing="tight">
                <Text style={{ fontWeight: 600 }}>
                  {t("dashboard:competitionFlow.node.wbdTitle")}
                </Text>
                <Toolbar>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={lobbyFinished || !homeId || !awayId}
                    onClick={() => void wbd("home")}
                  >
                    {t("dashboard:competitionFlow.node.wbd", { team: home })}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={lobbyFinished || !homeId || !awayId}
                    onClick={() => void wbd("away")}
                  >
                    {t("dashboard:competitionFlow.node.wbd", { team: away })}
                  </Button>
                </Toolbar>
              </Stack>
            ) : null}
          </Stack>
        </Panel.Body>
      </Panel>
    </div>
  );
}
