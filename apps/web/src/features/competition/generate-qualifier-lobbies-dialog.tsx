"use client"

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
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { generateQualifierLobbies } from "./api"

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function estimateSlots(days: number, stepHours: number): number {
  if (!(days > 0) || !(stepHours > 0)) return 0
  return Math.floor((days * 24) / stepHours)
}

/** Ask for days + spacing, then generate a timed qualifier lobby grid. */
export function GenerateQualifierLobbiesDialog({
  editionId,
  roundId,
  roundLabel,
  open,
  onOpenChange,
}: {
  editionId: string
  roundId?: string
  roundLabel?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [days, setDays] = useState("4")
  const [stepHours, setStepHours] = useState("2")
  const [startsAt, setStartsAt] = useState(() => toLocalInputValue(new Date()))

  useEffect(() => {
    if (!open) return
    setDays("4")
    setStepHours("2")
    setStartsAt(toLocalInputValue(new Date()))
  }, [open])

  const daysNum = Number(days)
  const stepNum = Number(stepHours)
  const previewCount = useMemo(
    () => estimateSlots(Number.isFinite(daysNum) ? daysNum : 0, Number.isFinite(stepNum) ? stepNum : 0),
    [daysNum, stepNum],
  )
  const valid =
    Boolean(roundId)
    && Number.isFinite(daysNum) && daysNum >= 1 && daysNum <= 30
    && Number.isFinite(stepNum) && stepNum > 0 && stepNum <= 24
    && Boolean(startsAt)

  const generate = useMutation({
    mutationFn: async () => {
      if (!roundId) throw new Error(t("dashboard:edition.opsGuide.toasts.noQualifierRound"))
      const start = new Date(startsAt)
      if (Number.isNaN(start.getTime())) throw new Error(t("dashboard:competitionFlow.generateQualInvalidStart"))
      const end = new Date(start.getTime() + daysNum * 24 * 3600_000)
      return generateQualifierLobbies(roundId, {
        days: daysNum,
        step_minutes: Math.round(stepNum * 60),
        window_start: start.toISOString(),
        window_end: end.toISOString(),
        include_past: false,
      })
    },
    onSuccess: (result) => {
      const row = asRecord(result) ?? {}
      const created = Number(row.created ?? 0)
      const rounds = Array.isArray(row.rounds) ? row.rounds : []
      const reason = String(asRecord(rounds[0])?.reason ?? "")
      if (created <= 0) {
        notify.error(
          reason
            ? t("dashboard:competitionFlow.generateQualNoneReason", { reason })
            : t("dashboard:competitionFlow.generateQualNone"),
        )
      } else {
        notify.success(t("dashboard:competitionFlow.generateQualCreated", { count: String(created) }))
        onOpenChange(false)
      }
      void qc.invalidateQueries({ queryKey: ["lobbies", editionId] })
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (valid && !generate.isPending) generate.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:competitionFlow.generateQualTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard:competitionFlow.generateQualDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <Stack spacing="loose">
            {roundLabel ? (
              <Text muted>{t("dashboard:competitionFlow.createLobbyRound", { round: roundLabel })}</Text>
            ) : null}
            <FormField
              label={t("dashboard:competitionFlow.generateQualStart")}
              description={t("dashboard:competitionFlow.generateQualStartHint")}
            >
              <Input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </FormField>
            <FormField
              label={t("dashboard:competitionFlow.generateQualDays")}
              description={t("dashboard:competitionFlow.generateQualDaysHint")}
            >
              <Input
                type="number"
                min={1}
                max={30}
                step={1}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                required
              />
            </FormField>
            <FormField
              label={t("dashboard:competitionFlow.generateQualStep")}
              description={t("dashboard:competitionFlow.generateQualStepHint")}
            >
              <Input
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                value={stepHours}
                onChange={(e) => setStepHours(e.target.value)}
                required
              />
            </FormField>
            <Text muted>
              {t("dashboard:competitionFlow.generateQualPreview", { count: String(previewCount) })}
            </Text>
            <Toolbar>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                {t("dashboard:common.cancel")}
              </Button>
              <Button type="submit" disabled={!valid} loading={generate.isPending}>
                {t("dashboard:competitionFlow.generateQualSubmit")}
              </Button>
            </Toolbar>
          </Stack>
        </form>
      </DialogContent>
    </Dialog>
  )
}
