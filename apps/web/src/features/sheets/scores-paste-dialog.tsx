import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Stack, Text, Toolbar } from '@osutourney/ui';
import { FormField } from '@/components/form-field';
import { normalizeAccuracyInput, type WinCondition } from '@/lib/score-visuals';
import './workspace-scores-grid.css';
import { type ScoreRow, type SheetPlayer, type RichBeatmap } from './scores-grid-model';

export function ScoresPasteDialog({
  editingScore,
  setEditingScore,
  t,
  allBeatmaps,
  players,
  winCondition,
  onSaveScores,
  scores,
  onNotify,
}: {
  editingScore: { index: number | null; beatmapId: string; playerId: string; score: string; accuracy: string; combo: string; } | null;
  setEditingScore: React.Dispatch<React.SetStateAction<{ index: number | null; beatmapId: string; playerId: string; score: string; accuracy: string; combo: string; } | null>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  allBeatmaps: RichBeatmap[];
  players: SheetPlayer[];
  winCondition: WinCondition;
  onSaveScores: ((scores: Record<string, unknown>[]) => void) | undefined;
  scores: ScoreRow[];
  onNotify: ((message: string) => void) | undefined;
}) {
  return (
    <Dialog
      open={Boolean(editingScore)}
      onOpenChange={(open) => !open && setEditingScore(null)}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.scoreDetails")}</DialogTitle>
        </DialogHeader>
        {editingScore ? (
          <Stack spacing="tight">
            <Text muted>
              {[
                allBeatmaps.find((bm) => bm.id === editingScore.beatmapId)?.title || editingScore.beatmapId,
                players.find((player) => player.id === editingScore.playerId)?.name ?? editingScore.playerId,
              ].join(" · ")}
            </Text>
            {winCondition === "score" || winCondition === "score_v2" ? (
              <FormField label={t("dashboard:sheets.score")}>
                <Input
                  type="number"
                  min={0}
                  value={editingScore.score}
                  onChange={(event) =>
                    setEditingScore({ ...editingScore, score: event.target.value })
                  }
                />
              </FormField>
            ) : null}
            {winCondition === "accuracy" ? (
              <FormField
                label={t("dashboard:sheets.accuracy")}
                description={t("dashboard:sheets.accuracyHint")}
              >
                <Input
                  value={editingScore.accuracy}
                  placeholder="98.5"
                  onChange={(event) =>
                    setEditingScore({ ...editingScore, accuracy: event.target.value })
                  }
                />
              </FormField>
            ) : null}
            {winCondition === "combo" ? (
              <FormField label={t("dashboard:sheets.combo")}>
                <Input
                  type="number"
                  min={0}
                  value={editingScore.combo}
                  onChange={(event) =>
                    setEditingScore({ ...editingScore, combo: event.target.value })
                  }
                />
              </FormField>
            ) : null}
            <Toolbar>
              <Button
                disabled={!onSaveScores}
                onClick={() => {
                  if (!editingScore || !onSaveScores) return
                  const score = Number(editingScore.score) || 0
                  const accuracy = normalizeAccuracyInput(editingScore.accuracy) ?? 0
                  const combo = Number(editingScore.combo) || 0
                  const existing =
                    editingScore.index != null ? scores[editingScore.index] : undefined
                  const next: ScoreRow = {
                    ...(existing ?? {}),
                    beatmap_id: editingScore.beatmapId,
                    player_id: editingScore.playerId,
                    score,
                    score_v2: score,
                    accuracy,
                    combo,
                    maxCombo: combo,
                  }
                  const rows =
                    editingScore.index != null
                      ? scores.map((row, index) => (index === editingScore.index ? next : row))
                      : [...scores, next]
                  onSaveScores(rows)
                  onNotify?.(
                    t(
                      editingScore.index == null
                        ? "dashboard:sheets.scoreAdded"
                        : "dashboard:common.saved",
                    ),
                  )
                  setEditingScore(null)
                }}
              >
                {t("dashboard:common.save")}
              </Button>
              {editingScore.index != null ? (
                <Button
                  variant="destructive"
                  onClick={() => {
                    if (!onSaveScores || editingScore.index == null) return
                    onSaveScores(scores.filter((_, index) => index !== editingScore.index))
                    onNotify?.(t("dashboard:sheets.scoreRemoved"))
                    setEditingScore(null)
                  }}
                >
                  {t("dashboard:sheets.deleteScore")}
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setEditingScore(null)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
