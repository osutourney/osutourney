import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Toolbar,
} from '@osutourney/ui';
import { FormField } from '@/components/form-field';
import './workspace-scores-grid.css';

export function ScoresImportDialog({
  importOpen,
  setImportOpen,
  setImportError,
  t,
  matchInput,
  setMatchInput,
  replaceScores,
  setReplaceScores,
  importError,
  importing,
  onImport,
  runImport,
}: {
  importOpen: boolean;
  setImportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setImportError: React.Dispatch<React.SetStateAction<string>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  matchInput: string;
  setMatchInput: React.Dispatch<React.SetStateAction<string>>;
  replaceScores: boolean;
  setReplaceScores: React.Dispatch<React.SetStateAction<boolean>>;
  importError: string;
  importing: boolean;
  onImport: ((input: { osuMatchId: string; replace: boolean; }) => Promise<{ imported: number; }>) | undefined;
  runImport: () => Promise<void>;
}) {
  return (
    <Dialog
      open={importOpen}
      onOpenChange={(open) => {
        setImportOpen(open)
        if (!open) setImportError("")
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.importMatch")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <FormField
            label={t("dashboard:lobby.osuMatchId")}
            description={t("dashboard:sheets.importMatchHint")}
          >
            <Input
              value={matchInput}
              onChange={(event) => setMatchInput(event.target.value)}
              placeholder="https://osu.ppy.sh/community/matches/…"
            />
          </FormField>
          <label className="field">
            <Checkbox
              checked={replaceScores}
              onCheckedChange={(checked) => setReplaceScores(checked === true)}
            />{" "}
            {t("dashboard:sheets.replaceScores")}
          </label>
          {importError ? <Text className="text-destructive">{importError}</Text> : null}
          <Toolbar>
            <Button disabled={importing || !onImport} onClick={() => runImport()}>
              {importing ? t("dashboard:common.uploading") : t("dashboard:sheets.importRun")}
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
