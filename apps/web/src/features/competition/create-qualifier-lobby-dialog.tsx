"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { createLobby } from "./api"

/** Creates a manual async lobby for a qualifier round. */
export function CreateQualifierLobbyDialog({
  editionId,
  roundId,
  roundLabel,
  open,
  onOpenChange,
}: {
  editionId: string
  /** Qualifier round the lobby belongs to; omitted when the edition has none yet. */
  roundId?: string
  roundLabel?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [name, setName] = useState("")

  const create = useMutation({
    mutationFn: () =>
      createLobby({
        edition_id: toEntityId(editionId),
        ...(roundId ? { round_id: toEntityId(roundId) } : {}),
        name: name.trim(),
        status: "open",
        settings: { mode: "async", source: "qualifiers_manual" },
      }),
    onSuccess: () => {
      notify.success(t("dashboard:competition.lobbyCreated"))
      setName("")
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["lobbies", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (name.trim() && !create.isPending) create.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:competitionFlow.createLobbyTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard:competitionFlow.createLobbyDescription")}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit}>
          <Stack spacing="loose">
            {roundLabel ? (
              <Text muted>{t("dashboard:competitionFlow.createLobbyRound", { round: roundLabel })}</Text>
            ) : null}
            <FormField
              label={t("dashboard:competitionFlow.lobbyNameField")}
              description={t("dashboard:competitionFlow.lobbyNameHint")}
            >
              <Input
                autoFocus
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("dashboard:competition.lobbyNamePlaceholder")}
              />
            </FormField>
            <Toolbar>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("dashboard:common.cancel")}
              </Button>
              <Button type="submit" disabled={!name.trim()} loading={create.isPending}>
                {t("dashboard:competitionFlow.addLobby")}
              </Button>
            </Toolbar>
          </Stack>
        </form>
      </DialogContent>
    </Dialog>
  )
}
