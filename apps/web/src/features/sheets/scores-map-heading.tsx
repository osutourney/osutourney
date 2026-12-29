import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  SlotChip,
} from '@osutourney/ui';
import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { IconDots } from '@tabler/icons-react';
import { type CSSProperties } from 'react';
import { AudioPlayer } from '@/components/audio-player/audio-player';
import { coverUrlValue, mpCommandsForBeatmap } from '@/lib/osu-beatmap';
import { comfortChipStyle } from '@/lib/score-visuals';
import './workspace-scores-grid.css';
import { type VotePref, type MarkType, type RichBeatmap } from './scores-grid-model';

export function ScoresMapHeading({
  bm,
  slotColors,
  t,
  copyText,
  gamemode,
  preview,
  renderChoices,
  mark,
  onMark,
  avg,
}: {
  bm: RichBeatmap;
  slotColors: Record<string, string>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  copyText: (text: string, message?: string | undefined) => void;
  gamemode: unknown;
  preview: string | undefined;
  renderChoices: (label: string, selected: VotePref | null, onPick: (key: MarkType) => void) => React.JSX.Element;
  mark: MarkType | null;
  onMark: (beatmapId: string, mark: MarkType | null) => void;
  avg: number | null;
}) {
  return (
    <div
      className="sheet-grid__map"
      style={
        bm.cover
          ? ({ ["--sheets-beatmap-cover" as string]: coverUrlValue(bm.cover) } as CSSProperties)
          : undefined
      }
    >
      <div className="sheet-grid__map-top">
        <SlotChip slot={bm.slot} colors={slotColors} />
        <span className="sheet-grid__map-name" title={bm.title || bm.id}>
          {bm.title || bm.id}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <IconButton
                size="icon-xs"
                variant="ghost"
                aria-label={t("dashboard:common.actions")}
              />
            }
          >
            <IconDots className="icon icon--sm" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={!bm.osuId}
              onClick={() =>
                copyText(mpCommandsForBeatmap(bm.osuId, bm.slot, { slotMods: bm.mods, mode: gamemodeIndex(gamemode) }))
              }
            >
              {t("dashboard:sheets.copyMp")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!bm.osuId} onClick={() => copyText(bm.osuId)}>
              {t("dashboard:sheets.copyId")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <span className="sheet-grid__meta">
        {[bm.difficulty && `[${bm.difficulty}]`, bm.artist, bm.bpm && `${bm.bpm} BPM`, bm.duration]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {preview ? <AudioPlayer compact url={preview} /> : null}
      <div className="sheet-grid__map-foot">
        {renderChoices(t("dashboard:sheets.teamDecision"), mark, (key) =>
          onMark(bm.id, mark === key ? null : key),
        )}
        {avg != null ? (
          <Badge
            variant="outline"
            style={comfortChipStyle(avg)}
            title={t("dashboard:sheets.avgComfort")}
          >
            {avg.toFixed(1)}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}
