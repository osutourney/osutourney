import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  IconButton,
  Input,
  SlotChip,
  Switch,
  Toolbar,
} from '@osutourney/ui';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { EntitySelect } from '@/components/entity-select';
import { SlotFilter } from '@/components/slot-filter';
import type { WinCondition } from '@/lib/score-visuals';
import './workspace-rounds-panel.css';
import { type MapDraft, readMetric } from './rounds-panel-model';

export function MapSettingsDialog({
  manageOpen,
  setManageOpen,
  t,
  modGroups,
  modTab,
  slotColors,
  setModTab,
  filteredDrafts,
  setMapDrafts,
  winOptions,
  editionId,
  openEditMap,
  setDeleteBeatmapId,
  openAddMaps,
  savingMaps,
  saveMapSettings,
}: {
  manageOpen: boolean;
  setManageOpen: React.Dispatch<React.SetStateAction<boolean>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  modGroups: string[];
  modTab: string;
  slotColors: Record<string, string>;
  setModTab: React.Dispatch<React.SetStateAction<string>>;
  filteredDrafts: MapDraft[];
  setMapDrafts: React.Dispatch<React.SetStateAction<MapDraft[]>>;
  winOptions: { value: WinCondition; label: string; }[];
  editionId: string | undefined;
  openEditMap: (id: string) => void;
  setDeleteBeatmapId: React.Dispatch<React.SetStateAction<string>>;
  openAddMaps: () => void;
  savingMaps: boolean;
  saveMapSettings: () => Promise<void>;
}) {
  return (
    <Dialog open={manageOpen} onOpenChange={setManageOpen}>
      <DialogContent className="sheets-workspace-rounds__manage-dialog" style={{ maxWidth: "48rem" }}>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.mapSettings")}</DialogTitle>
        </DialogHeader>
        <div className="sheets-workspace-rounds__map-settings">
          <SlotFilter
            className="sheets-workspace-rounds__mod-rail"
            groups={modGroups}
            value={modTab}
            colors={slotColors}
            onChange={setModTab}
          />
          <div>
            {filteredDrafts.length === 0 ? (
              <EmptyState title={t("dashboard:sheets.roundNoMaps")} />
            ) : (
              <div className="sheets-workspace-rounds__settings-list">
                {filteredDrafts.map((draft) => (
                  <div key={draft.id} className="sheets-workspace-rounds__settings-row">
                    <SlotChip slot={draft.slot} colors={slotColors} />
                    <div className="sheets-workspace-rounds__settings-main">
                      <span className="sheets-workspace-rounds__settings-title">
                        {draft.title || draft.id}
                        {draft.difficulty ? ` [${draft.difficulty}]` : ""}
                      </span>
                      <span className="sheets-workspace-rounds__settings-meta">
                        {[draft.artist, draft.id].filter(Boolean).join(" · ")}
                      </span>
                      <Input
                        value={draft.notes}
                        placeholder={t("dashboard:sheets.notes")}
                        onChange={(e) =>
                          setMapDrafts((rows) =>
                            rows.map((row) =>
                              row.id === draft.id ? { ...row, notes: e.target.value } : row,
                            ),
                          )
                        }
                      />
                    </div>
                    <EntitySelect
                      value={draft.rankingMetric}
                      options={winOptions}
                      onValueChange={(value) =>
                        setMapDrafts((rows) =>
                          rows.map((row) =>
                            row.id === draft.id
                              ? { ...row, rankingMetric: readMetric(value) }
                              : row,
                          ),
                        )
                      }
                    />
                    <label className="field" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      <Switch
                        checked={draft.enableFreeMod}
                        onCheckedChange={(checked) =>
                          setMapDrafts((rows) =>
                            rows.map((row) =>
                              row.id === draft.id
                                ? { ...row, enableFreeMod: Boolean(checked) }
                                : row,
                            ),
                          )
                        }
                        aria-label="FM"
                      />
                      <Badge variant="outline">FM</Badge>
                    </label>
                    <Toolbar>
                      {editionId ? null : (
                        <IconButton
                          variant="outline"
                          aria-label={t("dashboard:mappools.editBeatmap")}
                          title={t("dashboard:mappools.editBeatmap")}
                          onClick={() => openEditMap(draft.id)}
                        >
                          <IconPencil className="icon icon--sm" />
                        </IconButton>
                      )}
                      <IconButton
                        variant="destructive"
                        aria-label={t("dashboard:sheets.roundDeleteMap")}
                        title={t("dashboard:sheets.roundDeleteMap")}
                        onClick={() => setDeleteBeatmapId(draft.id)}
                      >
                        <IconTrash className="icon icon--sm" />
                      </IconButton>
                    </Toolbar>
                  </div>
                ))}
              </div>
            )}
            <div className="sheets-workspace-rounds__settings-footer">
              <Button
                size="sm"
                variant="outline"
                onClick={openAddMaps}
              >
                <IconPlus className="icon icon--sm" />
                {t("dashboard:sheets.roundAddMaps")}
              </Button>
              <Toolbar>
                <Button variant="outline" onClick={() => setManageOpen(false)}>
                  {t("dashboard:common.cancel")}
                </Button>
                <Button loading={savingMaps} onClick={() => void saveMapSettings()}>
                  {t("dashboard:common.save")}
                </Button>
              </Toolbar>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
