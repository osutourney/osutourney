import { useState } from "react"
import { createLocalMatch } from "../../lib/local/client"
import { updateLocalMatch } from "../../lib/local/crud"
import type { LocalEditionBundle, LocalMatch, LocalMatchFormat } from "../../lib/local/schema"
import type { RemoteLobby, StaffEdition } from "../../lib/remote-api"
import { matchPayload } from "./local-hub-logic"
import type { HubDialog } from "./local-hub-types"

type MatchFormInput = {
  editionId: string
  bundle: LocalEditionBundle | null
  lobbyByMatch: Map<string, LocalEditionBundle["lobbies"][number]>
  setDialog: (dialog: HubDialog) => void
  closeDialog: () => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
}

export function useLocalMatchForm({
  editionId,
  bundle,
  lobbyByMatch,
  setDialog,
  closeDialog,
  onOpenMatch,
}: MatchFormInput) {
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null)
  const [matchName, setMatchName] = useState("")
  const [matchFormat, setMatchFormat] = useState<LocalMatchFormat>("team_match")
  const [matchPoolId, setMatchPoolId] = useState("")
  const [redTeamId, setRedTeamId] = useState("")
  const [blueTeamId, setBlueTeamId] = useState("")

  function reset() {
    setEditingMatchId(null)
  }

  function openMatch(match?: LocalMatch) {
    const lobby = match ? lobbyByMatch.get(match.id) : undefined
    setEditingMatchId(match?.id ?? null)
    setMatchName(match?.name ?? "")
    setMatchFormat(match?.format ?? "team_match")
    setMatchPoolId(
      match?.mappoolId ?? lobby?.mappoolId ?? bundle?.mappools[0]?.id ?? "",
    )
    setRedTeamId(match?.homeTeamId ?? lobby?.redTeamId ?? "")
    setBlueTeamId(match?.awayTeamId ?? lobby?.blueTeamId ?? "")
    setDialog("match")
  }

  function handleSaveMatch() {
    if (!bundle || !matchPoolId) return
    if (matchFormat === "team_match" && (!redTeamId || !blueTeamId)) return
    const payload = matchPayload(
      {
        name: matchName,
        format: matchFormat,
        redTeamId,
        blueTeamId,
        mappoolId: matchPoolId,
      },
      bundle.teams,
    )
    if (editingMatchId) {
      updateLocalMatch(editionId, editingMatchId, payload)
      closeDialog()
      return
    }
    const created = createLocalMatch({
      editionId,
      ...payload,
      rules: {
        format: matchFormat,
        draft: bundle.edition.matchRules.draft,
      },
    })
    closeDialog()
    onOpenMatch(created.lobby, created.edition)
  }

  return {
    editingMatchId,
    matchName,
    setMatchName,
    matchFormat,
    setMatchFormat,
    matchPoolId,
    setMatchPoolId,
    redTeamId,
    setRedTeamId,
    blueTeamId,
    setBlueTeamId,
    reset,
    openMatch,
    handleSaveMatch,
  }
}
