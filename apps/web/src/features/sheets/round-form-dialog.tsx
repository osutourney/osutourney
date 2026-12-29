import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Textarea,
  Toolbar,
} from '@osutourney/ui';
import { EntitySelect } from '@/components/entity-select';
import { FormField } from '@/components/form-field';
import './workspace-rounds-panel.css';

export function RoundFormDialog({
  roundForm,
  setRoundForm,
  t,
  editionId,
  editionOptions,
  newRoundId,
  setNewRoundId,
  newRoundName,
  setNewRoundName,
  newRoundNotes,
  setNewRoundNotes,
  saveRound,
  canSaveRound,
}: {
  roundForm: "create" | "edit" | null;
  setRoundForm: React.Dispatch<React.SetStateAction<"create" | "edit" | null>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  editionId: string | undefined;
  editionOptions: { value: string; label: string; }[];
  newRoundId: string;
  setNewRoundId: React.Dispatch<React.SetStateAction<string>>;
  newRoundName: string;
  setNewRoundName: React.Dispatch<React.SetStateAction<string>>;
  newRoundNotes: string;
  setNewRoundNotes: React.Dispatch<React.SetStateAction<string>>;
  saveRound: () => Promise<void>;
  canSaveRound: boolean;
}) {
  return (
    <Dialog open={roundForm !== null} onOpenChange={(open) => !open && setRoundForm(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(roundForm === "edit" ? "dashboard:sheets.roundEdit" : "dashboard:sheets.roundCreate")}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          {editionId && roundForm !== "edit" ? (
            <FormField
              label={t("dashboard:sheets.roundColumn")}
              description={t("dashboard:sheets.roundEditionHint")}
            >
              <EntitySelect
                options={editionOptions}
                value={newRoundId || null}
                onValueChange={(value) => setNewRoundId(value ?? "")}
                placeholder={t("dashboard:common.select")}
              />
            </FormField>
          ) : null}
          <FormField
            label={t("dashboard:sheets.roundName")}
            description={editionId ? t("dashboard:sheets.roundNameHint") : undefined}
          >
            <Input
              value={newRoundName}
              maxLength={96}
              onChange={(event) => setNewRoundName(event.target.value)}
            />
          </FormField>
          <FormField
            label={t("dashboard:sheets.notes")}
            description={t("dashboard:sheets.roundNotesHint")}
          >
            <Textarea
              value={newRoundNotes}
              maxLength={4000}
              rows={3}
              onChange={(event) => setNewRoundNotes(event.target.value)}
            />
          </FormField>
          <Toolbar>
            <Button onClick={() => saveRound()} disabled={!canSaveRound}>
              {t("dashboard:common.save")}
            </Button>
            <Button variant="outline" onClick={() => setRoundForm(null)}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
