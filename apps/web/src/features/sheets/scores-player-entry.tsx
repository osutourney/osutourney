import { Button, IconButton } from '@osutourney/ui';
import { IconPlus } from '@tabler/icons-react';
import { resolveScoreStopColor, scoreMetricValue, type WinCondition } from '@/lib/score-visuals';
import './workspace-scores-grid.css';
import { type ScoreRow, type SheetPlayer, type RichBeatmap, scoreNumber, formatMetric } from './scores-grid-model';
import type { ScoreColorStop } from '../../lib/score-visuals';

export function ScoresPlayerEntry({
  plays,
  bestColor,
  t,
  best,
  metric,
  avg,
  stops,
  scores,
  disabled,
  onSaveScores,
  setEditingScore,
  bm,
  player,
}: {
  plays: ScoreRow[];
  bestColor: string | null;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  best: number | null;
  metric: WinCondition;
  avg: number | null;
  stops: ScoreColorStop[];
  scores: ScoreRow[];
  disabled: boolean | undefined;
  onSaveScores: ((scores: Record<string, unknown>[]) => void) | undefined;
  setEditingScore: React.Dispatch<React.SetStateAction<{ index: number | null; beatmapId: string; playerId: string; score: string; accuracy: string; combo: string; } | null>>;
  bm: RichBeatmap;
  player: SheetPlayer;
}) {
  return (
    <div className="sheet-grid__scores">
      {plays.length > 1 ? (
        <span
          className="sheet-grid__score-best"
          style={bestColor ? { color: bestColor } : undefined}
          title={t("dashboard:sheets.best")}
        >
          {formatMetric(best, metric)}
        </span>
      ) : null}
      {plays.length > 1 ? (
        <span className="sheet-grid__meta">
          {t("dashboard:sheets.avg")}: {formatMetric(avg, metric)}
        </span>
      ) : null}
      <div className="sheet-grid__plays">
        {plays.length === 0 ? <span className="sheet-grid__none">—</span> : null}
        {plays.map((play, index) => {
          const value = scoreMetricValue(metric, play)
          const color = resolveScoreStopColor(value, stops)
          const scoreIndex = scores.indexOf(play)
          const accuracy = scoreNumber(play.accuracy)
          return (
            <Button
              key={String(play.id ?? index)}
              size="xs"
              variant="outline"
              disabled={disabled || !onSaveScores || scoreIndex < 0}
              style={color ? { color } : undefined}
              title={t("dashboard:sheets.scoreDetails")}
              onClick={() =>
                setEditingScore({
                  index: scoreIndex,
                  beatmapId: bm.id,
                  playerId: player.id,
                  score: String(scoreNumber(play.score ?? play.score_v2) ?? ""),
                  accuracy: accuracy == null ? "" : String(Number((accuracy * 100).toFixed(2))),
                  combo: String(scoreNumber(play.combo ?? play.maxCombo) ?? ""),
                })
              }
            >
              {formatMetric(value, metric)}
            </Button>
          )
        })}
        {onSaveScores && !disabled ? (
          <IconButton
            size="icon-xs"
            variant="ghost"
            aria-label={t("dashboard:sheets.addScore")}
            title={t("dashboard:sheets.addScore")}
            onClick={() =>
              setEditingScore({
                index: null,
                beatmapId: bm.id,
                playerId: player.id,
                score: "",
                accuracy: "",
                combo: "",
              })
            }
          >
            <IconPlus className="icon icon--sm" />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
