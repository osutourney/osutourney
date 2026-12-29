import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
} from '@osutourney/ui';
import { IconDots, IconPencil, IconPlus, IconSettings, IconTrash } from '@tabler/icons-react';
import './workspace-rounds-panel.css';
import { type WorkspaceRound } from './rounds-panel-model';

export function RoundsPanelHeader({
  rounds,
  currentRound,
  setActiveRound,
  t,
  canManage,
  openRoundForm,
  openAddMaps,
  openManageMaps,
  setDeleteRoundOpen,
}: {
  rounds: WorkspaceRound[];
  currentRound: WorkspaceRound | null;
  setActiveRound: (next: string) => void;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  canManage: boolean;
  openRoundForm: (mode: "create" | "edit") => void;
  openAddMaps: () => void;
  openManageMaps: () => void;
  setDeleteRoundOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <div className="sheets-workspace-rounds__strip">
      {rounds.length ? (
        <Tabs
          className="sheets-workspace-rounds__tabs"
          value={currentRound?.round_id ?? null}
          onValueChange={(value) => setActiveRound(String(value ?? ""))}
        >
          <TabsList aria-label={t("dashboard:sheets.roundsTitle")}>
            {rounds.map((round) => (
              <TabsTrigger key={round.round_id} value={round.round_id}>
                {round.name || `${t("dashboard:sheets.roundColumn")} ${round.round_id}`}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : (
        <Text muted>{t("dashboard:sheets.noRounds")}</Text>
      )}
      {canManage ? (
        <div className="sheets-workspace-rounds__actions">
          <Button size="sm" variant="outline" onClick={() => openRoundForm("create")}>
            <IconPlus className="icon icon--sm" />
            {t("dashboard:sheets.roundCreate")}
          </Button>
          {currentRound ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <IconButton variant="ghost" aria-label={t("dashboard:sheets.roundActions")} />
                }
              >
                <IconDots className="icon icon--sm" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => openRoundForm("edit")}>
                  <IconPencil />
                  {t("dashboard:sheets.roundEdit")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={openAddMaps}>
                  <IconPlus />
                  {t("dashboard:sheets.roundAddMaps")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={openManageMaps}>
                  <IconSettings />
                  {t("dashboard:sheets.mapSettings")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setDeleteRoundOpen(true)}>
                  <IconTrash />
                  {t("dashboard:sheets.roundDelete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
