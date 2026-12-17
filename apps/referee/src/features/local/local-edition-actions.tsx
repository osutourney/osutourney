import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconPlus, IconUpload } from "@tabler/icons-react"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { pickJsonFileText } from "../../lib/local/file-dialog"
import { bundleToStaffEdition, bundleToStaffTournament } from "../../lib/local/mappers"
import type { LocalEditionBundle } from "../../lib/local/schema"
import {
  createLocalEdition,
  getLocalBundle,
  importLocalBundleJson,
  parseLocalBundleJson,
} from "../../lib/local/store"
import type { StaffEdition, StaffTournament } from "../../lib/remote-api"
import { ConfirmActionDialog } from "../workspace/confirm-action-dialog"

type LocalEditionActionsProps = {
  t: (key: RefereeMessageKey) => string
  onOpened: (edition: StaffEdition, tournament: StaffTournament) => void
  onStoreChanged?: () => void
}

type PendingImport = {
  bundle: LocalEditionBundle
  replaces: boolean
}

/** Create / import local editions (list lives in StaffHome with remote ones). */
export function LocalEditionActions({
  t,
  onOpened,
  onStoreChanged,
}: LocalEditionActionsProps) {
  const [open, setOpen] = useState(false)
  const [tournamentName, setTournamentName] = useState("")
  const [editionName, setEditionName] = useState("")
  const [abbreviation, setAbbreviation] = useState("")
  const [importError, setImportError] = useState<string | null>(null)
  const [importOk, setImportOk] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)

  function resetForm() {
    setTournamentName("")
    setEditionName("")
    setAbbreviation("")
  }

  function handleCreate() {
    const tn = tournamentName.trim()
    const en = editionName.trim() || tn
    if (!tn) return
    const bundle = createLocalEdition({
      tournamentName: tn,
      editionName: en,
      abbreviation: abbreviation.trim() || undefined,
    })
    resetForm()
    setOpen(false)
    onStoreChanged?.()
    onOpened(bundleToStaffEdition(bundle), bundleToStaffTournament(bundle))
  }

  async function handlePickImport() {
    setImportError(null)
    setImportOk(false)
    setImportBusy(true)
    try {
      const text = await pickJsonFileText()
      if (text == null) return
      const bundle = parseLocalBundleJson(JSON.parse(text) as unknown)
      setPendingImport({
        bundle,
        replaces: Boolean(getLocalBundle(bundle.edition.id)),
      })
    } catch {
      setImportError(t("localImportFailed"))
    } finally {
      setImportBusy(false)
    }
  }

  function handleConfirmImport() {
    if (!pendingImport) return
    try {
      importLocalBundleJson(pendingImport.bundle)
      setPendingImport(null)
      setImportOk(true)
      onStoreChanged?.()
    } catch {
      setPendingImport(null)
      setImportError(t("localImportFailed"))
    }
  }

  const importConfirmBody = pendingImport
    ? (pendingImport.replaces
        ? t("localImportConfirmReplace")
        : t("localImportConfirmBody")
      )
        .replace("{tournament}", pendingImport.bundle.tournament.name)
        .replace("{edition}", pendingImport.bundle.edition.name)
    : ""

  return (
    <>
      <div className="ref-local-section__actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={importBusy}
          onClick={() => void handlePickImport()}
        >
          <IconUpload size={16} />
          <span>{t("localImport")}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            resetForm()
            setOpen(true)
          }}
        >
          <IconPlus size={16} />
          <span>{t("localCreate")}</span>
        </Button>
      </div>

      {importError ? <Text className="ref-local-section__error">{importError}</Text> : null}
      {importOk ? <Text muted>{t("localImportOk")}</Text> : null}

      <ConfirmActionDialog
        open={Boolean(pendingImport)}
        title={t("localImportConfirmTitle")}
        body={importConfirmBody}
        cancelLabel={t("cancel")}
        confirmLabel={t("localImportConfirm")}
        confirmVariant="secondary"
        onOpenChange={(next) => {
          if (!next) setPendingImport(null)
        }}
        onConfirm={handleConfirmImport}
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) resetForm()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("localCreate")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="ref-local-field">
              <span>{t("localTournamentName")}</span>
              <Input
                value={tournamentName}
                onChange={(e) => setTournamentName(e.target.value)}
                placeholder={t("localTournamentName")}
              />
            </label>
            <label className="ref-local-field">
              <span>{t("localEditionName")}</span>
              <Input
                value={editionName}
                onChange={(e) => setEditionName(e.target.value)}
                placeholder={t("localEditionName")}
              />
            </label>
            <label className="ref-local-field">
              <span>{t("localAbbreviation")}</span>
              <Input
                value={abbreviation}
                onChange={(e) => setAbbreviation(e.target.value)}
                placeholder="ABC"
              />
            </label>
            <Toolbar>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="button" onClick={handleCreate} disabled={!tournamentName.trim()}>
                {t("localSave")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  )
}
