'use client';

import { Button, Panel, Stack, Text, Toolbar } from '@osutourney/ui';
import { useFeedback } from '@/components/feedback/confirm-dialog';
import type { UseMutationResult } from '@tanstack/react-query';

export function SheetResultPanel({
  t,
  closeAdvance,
  lobbyFinished,
  lobbyClosed,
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
  lobbyClosed: boolean;
  showWbd: boolean;
  homeId: string;
  awayId: string;
  wbd: (winner: "home" | "away") => Promise<void>;
  home: string;
  away: string;
}) {
  const feedback = useFeedback();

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
                disabled={lobbyClosed}
                onClick={() => {
                  void (async () => {
                    const ok = await feedback.confirm({
                      title: t("dashboard:lobby.closeAndAdvanceConfirmTitle"),
                      description: t("dashboard:lobby.closeAndAdvanceConfirm"),
                      confirmLabel: t("dashboard:lobby.closeAndAdvance"),
                    });
                    if (ok) closeAdvance.mutate();
                  })();
                }}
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
