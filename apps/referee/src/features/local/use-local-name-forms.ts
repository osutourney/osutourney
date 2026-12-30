import { useState } from "react"
import {
  renameLocalEdition,
  upsertLocalMappool,
  upsertLocalTeam,
} from "../../lib/local/crud"
import type { LocalEditionBundle, LocalTeam } from "../../lib/local/schema"
import type { HubDialog } from "./local-hub-types"

type NameFormsInput = {
  editionId: string
  bundle: LocalEditionBundle | null
  setDialog: (dialog: HubDialog) => void
  closeDialog: () => void
}

/** The dialogs that only ask for names: edition, team and mappool. */
export function useLocalNameForms({ editionId, bundle, setDialog, closeDialog }: NameFormsInput) {
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null)
  const [editingMappoolId, setEditingMappoolId] = useState<string | null>(null)
  const [tournamentName, setTournamentName] = useState("")
  const [editionName, setEditionName] = useState("")
  const [teamName, setTeamName] = useState("")
  const [poolName, setPoolName] = useState("")

  function reset() {
    setEditingTeamId(null)
    setEditingMappoolId(null)
  }

  function openRename() {
    if (!bundle) return
    setTournamentName(bundle.tournament.name)
    setEditionName(bundle.edition.name)
    setDialog("rename")
  }

  function openTeam(team?: LocalTeam) {
    setEditingTeamId(team?.id ?? null)
    setTeamName(team?.name ?? "")
    setDialog("team")
  }

  function openMappool(pool?: { id: string; name: string }) {
    setEditingMappoolId(pool?.id ?? null)
    setPoolName(pool?.name ?? "")
    setDialog("mappool")
  }

  function handleRename() {
    renameLocalEdition(editionId, { tournamentName, editionName })
    closeDialog()
  }

  function handleSaveTeam() {
    if (!teamName.trim()) return
    upsertLocalTeam(editionId, {
      id: editingTeamId ?? undefined,
      name: teamName,
    })
    closeDialog()
  }

  function handleSaveMappool() {
    if (!poolName.trim()) return
    upsertLocalMappool(editionId, {
      id: editingMappoolId ?? undefined,
      name: poolName,
    })
    closeDialog()
  }

  return {
    editingTeamId,
    editingMappoolId,
    tournamentName,
    setTournamentName,
    editionName,
    setEditionName,
    teamName,
    setTeamName,
    poolName,
    setPoolName,
    reset,
    openRename,
    openTeam,
    openMappool,
    handleRename,
    handleSaveTeam,
    handleSaveMappool,
  }
}
