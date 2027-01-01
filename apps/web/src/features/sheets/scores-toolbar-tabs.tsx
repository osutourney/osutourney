import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger, Text } from '@osutourney/ui';
import { gamemodeIndex } from '@osutourney/rules/beatmap-stats';
import { IconCopy, IconDownload } from '@tabler/icons-react';
import { ListCount } from '@/components/list-filters';
import { SlotFilter } from '@/components/slot-filter';
import { mpCommandsForBeatmap } from '@/lib/osu-beatmap';
import './workspace-scores-grid.css';
import { type RichBeatmap } from './scores-grid-model';

export function ScoresToolbarTabs({
  tab,
  setTab,
  t,
  search,
  setSearch,
  allBeatmaps,
  copyText,
  gamemode,
  onImport,
  disabled,
  setImportOpen,
  modGroups,
  modGroup,
  slotColors,
  setModGroup,
  beatmaps,
  isMobile,
  mapCards,
  mapTable,
}: {
  tab: "scores" | "team";
  setTab: React.Dispatch<React.SetStateAction<"scores" | "team">>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  allBeatmaps: RichBeatmap[];
  copyText: (text: string, message?: string | undefined) => void;
  gamemode: unknown;
  onImport: ((input: { osuMatchId: string; replace: boolean; }) => Promise<{ imported: number; }>) | undefined;
  disabled: boolean | undefined;
  setImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  modGroups: string[];
  modGroup: string;
  slotColors: Record<string, string>;
  setModGroup: React.Dispatch<React.SetStateAction<string>>;
  beatmaps: RichBeatmap[];
  isMobile: boolean;
  mapCards: React.JSX.Element;
  mapTable: React.JSX.Element;
}) {
  return (
    <Tabs
      className="sheet-grid__body"
      value={tab}
      onValueChange={(value) => setTab(value === "scores" ? "scores" : "team")}
    >
      <div className="sheet-grid__toolbar">
        <TabsList>
          <TabsTrigger value="team">{t("dashboard:sheets.tabTeam")}</TabsTrigger>
          <TabsTrigger value="scores">{t("dashboard:sheets.tabScores")}</TabsTrigger>
        </TabsList>
        <Input
          className="sheet-grid__search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("dashboard:sheets.searchMaps")}
          aria-label={t("dashboard:sheets.searchMaps")}
        />
        <div className="sheet-grid__tools">
          <Button
            size="sm"
            variant="outline"
            disabled={!allBeatmaps.some((bm) => bm.osuId)}
            onClick={() =>
              copyText(
                allBeatmaps
                  .map((bm) => mpCommandsForBeatmap(bm.osuId, bm.slot, { slotMods: bm.mods, mode: gamemodeIndex(gamemode) }))
                  .filter(Boolean)
                  .join("\n"),
              )
            }
          >
            <IconCopy className="icon icon--sm" />
            {t("dashboard:sheets.copyAllMp")}
          </Button>
          {onImport && !disabled ? (
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
              <IconDownload className="icon icon--sm" />
              {t("dashboard:sheets.importMatch")}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="sheet-grid__filters">
        {modGroups.length > 1 ? (
          <SlotFilter groups={modGroups} value={modGroup} colors={slotColors} onChange={setModGroup} />
        ) : null}
        <ListCount shown={beatmaps.length} total={allBeatmaps.length} />
      </div>

      <TabsContent value={tab}>
        {beatmaps.length === 0 ? (
          <Text muted>{t("dashboard:list.emptyFiltered")}</Text>
        ) : null}
        {beatmaps.length > 0 && isMobile ? mapCards : null}
        {beatmaps.length > 0 && !isMobile ? mapTable : null}
      </TabsContent>
    </Tabs>
  );
}
