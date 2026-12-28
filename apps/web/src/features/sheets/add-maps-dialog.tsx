import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  SlotChip,
  Stack,
  Text,
  Toolbar,
} from '@osutourney/ui';
import { type CSSProperties } from 'react';
import { EntitySelect } from '@/components/entity-select';
import { FormField } from '@/components/form-field';
import { coverUrlValue } from '@/lib/osu-beatmap';
import './workspace-rounds-panel.css';

export function AddMapsDialog({
  addMapsOpen,
  editionId,
  setAddMapsOpen,
  t,
  mappoolOptions,
  selectedMappool,
  setSelectedMappool,
  setSelectedBeatmaps,
  availableBeatmaps,
  allSelected,
  addableIds,
  selectedBeatmaps,
  currentBeatmaps,
  slotColors,
  addBeatmaps,
}: {
  addMapsOpen: boolean;
  editionId: string | undefined;
  setAddMapsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  mappoolOptions: { value: string; label: string; }[];
  selectedMappool: string;
  setSelectedMappool: React.Dispatch<React.SetStateAction<string>>;
  setSelectedBeatmaps: React.Dispatch<React.SetStateAction<string[]>>;
  availableBeatmaps: { id: string; slot: string; title: string; artist: string; difficulty: string; cover: string; rankingMetric: string; enableFreeMod: boolean; }[];
  allSelected: boolean;
  addableIds: string[];
  selectedBeatmaps: string[];
  currentBeatmaps: string[];
  slotColors: Record<string, string>;
  addBeatmaps: () => Promise<void>;
}) {
  return (
    <Dialog open={addMapsOpen && Boolean(editionId)} onOpenChange={setAddMapsOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.roundAddMaps")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <FormField
            label={t("dashboard:sheets.roundSelectMappool")}
            description={t("dashboard:sheets.roundMappoolHint")}
          >
            <EntitySelect
              options={mappoolOptions}
              value={selectedMappool || null}
              onValueChange={(value) => {
                setSelectedMappool(value ?? "")
                setSelectedBeatmaps([])
              }}
              placeholder={t("dashboard:sheets.roundSelectMappool")}
            />
          </FormField>
          {availableBeatmaps.length === 0 ? (
            <Text muted>{t("dashboard:sheets.roundNoMaps")}</Text>
          ) : (
            <>
              <label className="sheets-workspace-rounds__pick-all">
                <Checkbox
                  checked={allSelected}
                  disabled={!addableIds.length}
                  onCheckedChange={() => setSelectedBeatmaps(allSelected ? [] : addableIds)}
                />
                {t("dashboard:sheets.selectAllMaps")}
                <Text muted>
                  {selectedBeatmaps.length}/{addableIds.length}
                </Text>
              </label>
              <div className="sheets-workspace-rounds__map-list">
                {availableBeatmaps.map((map) => {
                  const added = currentBeatmaps.includes(map.id)
                  const checked = selectedBeatmaps.includes(map.id)
                  return (
                    <label
                      key={map.id}
                      className="sheets-workspace-rounds__map"
                      data-added={added || undefined}
                      style={
                        map.cover
                          ? ({
                              ["--sheets-beatmap-cover" as string]: coverUrlValue(map.cover),
                            } as CSSProperties)
                          : undefined
                      }
                    >
                      <Checkbox
                        checked={added || checked}
                        disabled={added || !map.id}
                        onCheckedChange={() =>
                          setSelectedBeatmaps((rows) =>
                            checked ? rows.filter((id) => id !== map.id) : [...rows, map.id],
                          )
                        }
                      />
                      <SlotChip slot={map.slot} colors={slotColors} />
                      <span className="sheets-workspace-rounds__settings-main">
                        <span className="sheets-workspace-rounds__settings-title">
                          {map.title || map.id}
                        </span>
                        <span className="sheets-workspace-rounds__settings-meta">
                          {[map.difficulty && `[${map.difficulty}]`, map.artist]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      {added ? (
                        <Badge variant="outline">{t("dashboard:sheets.mapAlreadyAdded")}</Badge>
                      ) : null}
                    </label>
                  )
                })}
              </div>
            </>
          )}
          <Toolbar>
            <Button disabled={!selectedBeatmaps.length} onClick={() => void addBeatmaps()}>
              {t("dashboard:sheets.roundAddSelected")}
            </Button>
            <Button variant="outline" onClick={() => setAddMapsOpen(false)}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
