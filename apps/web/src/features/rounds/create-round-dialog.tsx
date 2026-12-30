"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { createRound } from "@/features/competition/api"
import {
  ROUND_CODE_OPTIONS,
  roundCodeLabel,
  roundFormatForCode,
  roundTypeForCode,
  type RoundCode,
} from "@/features/competition/round-options"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { toEntityId } from "@/lib/public-id"
import { type Row } from "@/features/rounds/rounds-model"

export function CreateRoundDialog({
  open,
  onOpenChange,
  editionId,
  divisions,
  defaultDivisionId,
  nextIndex,
  showDivision,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  divisions: Row[]
  defaultDivisionId: string
  nextIndex: number
  showDivision: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [divisionId, setDivisionId] = useState("")
  const [code, setCode] = useState("")

  const defaultDivision =
    divisions.find((row) => row.isDefault) ?? divisions[0]
  const firstDivision = defaultDivision ? String(defaultDivision.id) : ""
  const knownDefault = divisions.some((row) => String(row.id) === defaultDivisionId)
  const effectiveDivision =
    divisionId ||
    (showDivision && knownDefault ? defaultDivisionId : firstDivision)

  const create = useMutation({
    mutationFn: () => {
      const roundCode = code as RoundCode
      return createRound({
        division_id: effectiveDivision ? toEntityId(effectiveDivision) : undefined,
        index: nextIndex,
        name: roundCodeLabel(roundCode),
        settings: { code: roundCode, type: roundTypeForCode(roundCode), format: roundFormatForCode(roundCode) },
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:structure.roundCreated"))
      setCode("")
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:structure.createRound")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          {showDivision ? (
            <FormField
              label={t("dashboard:common.colDivision")}
              description={t("dashboard:structure.divisionSelectHint")}
            >
              <EntitySelect
                value={effectiveDivision || null}
                onValueChange={(next) => setDivisionId(next ?? "")}
                placeholder={t("dashboard:divisions.chooseDivision")}
                options={divisions.map((row) => ({ value: String(row.id), label: labelOf(row) }))}
              />
            </FormField>
          ) : null}
          <FormField
            label={t("dashboard:structure.roundCode")}
            description={t("dashboard:structure.roundCodeHint")}
          >
            <EntitySelect
              value={code || null}
              onValueChange={(next) => setCode(next ?? "")}
              placeholder={t("dashboard:structure.roundCode")}
              options={ROUND_CODE_OPTIONS.map((value) => ({ value, label: roundCodeLabel(value) }))}
            />
          </FormField>
          <Toolbar className="round-dialog__actions">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button
              disabled={!effectiveDivision || !code}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              {t("dashboard:structure.createRound")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
