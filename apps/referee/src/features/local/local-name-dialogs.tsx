import { Input, PropField, PropGrid } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"
import { LocalFormDialog } from "./local-form-dialog"
import type { HubDialog } from "./local-hub-types"
import type { useLocalNameForms } from "./use-local-name-forms"

type NameDialogProps = {
  t: (key: RefereeMessageKey) => string
  dialog: HubDialog
  closeDialog: () => void
  forms: ReturnType<typeof useLocalNameForms>
}

export function LocalRenameDialog({ t, dialog, closeDialog, forms }: NameDialogProps) {
  const { tournamentName, setTournamentName, editionName, setEditionName, handleRename } = forms
  return (
    <LocalFormDialog
      open={dialog === "rename"}
      title={t("localEditEdition")}
      onClose={closeDialog}
      onSubmit={handleRename}
      canSubmit={Boolean(tournamentName.trim() && editionName.trim())}
      cancelLabel={t("cancel")}
      submitLabel={t("localSave")}
    >
      <PropGrid columns={2}>
        <PropField label={t("localTournamentName")} htmlFor="local-tournament-name">
          <Input id="local-tournament-name" value={tournamentName} onChange={(e) => setTournamentName(e.target.value)} />
        </PropField>
        <PropField label={t("localEditionName")} htmlFor="local-edition-name">
          <Input id="local-edition-name" value={editionName} onChange={(e) => setEditionName(e.target.value)} />
        </PropField>
      </PropGrid>
    </LocalFormDialog>
  )
}

export function LocalTeamNameDialog({ t, dialog, closeDialog, forms }: NameDialogProps) {
  const { editingTeamId, teamName, setTeamName, handleSaveTeam } = forms
  return (
    <LocalFormDialog
      open={dialog === "team"}
      title={editingTeamId ? t("localEditTeam") : t("localAddTeam")}
      onClose={closeDialog}
      onSubmit={handleSaveTeam}
      canSubmit={Boolean(teamName.trim())}
      cancelLabel={t("cancel")}
      submitLabel={t("localSave")}
    >
      <PropField label={t("localTeamName")} htmlFor="local-team-name">
        <Input id="local-team-name" autoFocus value={teamName} onChange={(e) => setTeamName(e.target.value)} />
      </PropField>
    </LocalFormDialog>
  )
}

export function LocalMappoolDialog({ t, dialog, closeDialog, forms }: NameDialogProps) {
  const { editingMappoolId, poolName, setPoolName, handleSaveMappool } = forms
  return (
    <LocalFormDialog
      open={dialog === "mappool"}
      title={editingMappoolId ? t("localEditMappool") : t("localAddMappool")}
      onClose={closeDialog}
      onSubmit={handleSaveMappool}
      canSubmit={Boolean(poolName.trim())}
      cancelLabel={t("cancel")}
      submitLabel={t("localSave")}
    >
      <PropField label={t("localMappoolName")} htmlFor="local-pool-name">
        <Input id="local-pool-name" autoFocus value={poolName} onChange={(e) => setPoolName(e.target.value)} />
      </PropField>
    </LocalFormDialog>
  )
}
