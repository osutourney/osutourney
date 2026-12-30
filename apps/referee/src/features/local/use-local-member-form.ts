import { useState } from "react"
import { upsertLocalPlayer } from "../../lib/local/crud"
import type { LocalEditionBundle, LocalPlayer } from "../../lib/local/schema"
import type { HubDialog } from "./local-hub-types"

type MemberFormInput = {
  editionId: string
  bundle: LocalEditionBundle | null
  setDialog: (dialog: HubDialog) => void
  closeDialog: () => void
}

export function useLocalMemberForm({ editionId, bundle, setDialog, closeDialog }: MemberFormInput) {
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null)
  const [memberName, setMemberName] = useState("")
  const [memberOsuId, setMemberOsuId] = useState("")
  const [memberDiscordId, setMemberDiscordId] = useState("")
  const [memberDiscordUsername, setMemberDiscordUsername] = useState("")
  const [memberTeamId, setMemberTeamId] = useState("")

  function reset() {
    setEditingPlayerId(null)
  }

  function openMember(player?: LocalPlayer, teamId?: string) {
    setEditingPlayerId(player?.id ?? null)
    setMemberName(player?.osuUsername ?? player?.username ?? "")
    setMemberOsuId(player?.osuId ?? "")
    setMemberDiscordId(player?.discordId ?? "")
    setMemberDiscordUsername(player?.discordUsername ?? "")
    setMemberTeamId(
      player?.teamId ?? teamId ?? bundle?.teams[0]?.id ?? memberTeamId,
    )
    setDialog("member")
  }

  function handleSaveMember() {
    if (!memberName.trim() || !memberTeamId) return
    const osuUsername = memberName.trim()
    upsertLocalPlayer(editionId, {
      id: editingPlayerId ?? undefined,
      teamId: memberTeamId,
      username: osuUsername,
      osuUsername,
      osuId: memberOsuId.trim() || null,
      discordId: memberDiscordId.trim() || null,
      discordUsername: memberDiscordUsername.trim() || null,
    })
    closeDialog()
  }

  return {
    editingPlayerId,
    memberName,
    setMemberName,
    memberOsuId,
    setMemberOsuId,
    memberDiscordId,
    setMemberDiscordId,
    memberDiscordUsername,
    setMemberDiscordUsername,
    memberTeamId,
    setMemberTeamId,
    reset,
    openMember,
    handleSaveMember,
  }
}
